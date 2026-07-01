import { test, expect, type Page } from "@playwright/test";

// Helper: wait for SSE connection and at least one price to appear
async function waitForPrices(page: Page): Promise<void> {
  await expect(page.getByText("connected")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("td.tabular-nums").first()).not.toHaveText("--", {
    timeout: 10_000,
  });
}

// Helper: get the cash balance text from the header
function cashLocator(page: Page) {
  // Portfolio value has text-accent-blue; Cash does not
  return page.locator("header span.font-bold:not(.text-accent-blue)");
}

// Helper: parse dollar string like "$9,234.56" to number
function parseDollar(text: string): number {
  return parseFloat(text.replace(/[$,]/g, ""));
}

// Helper: execute a trade via the TradeBar and wait for confirmation
async function executeTrade(
  page: Page,
  ticker: string,
  qty: number,
  side: "BUY" | "SELL"
): Promise<void> {
  await page.getByPlaceholder("Ticker", { exact: true }).fill(ticker);
  await page.getByPlaceholder("Qty").fill(String(qty));
  await page.getByRole("button", { name: side }).click();
  // Status message appears briefly, e.g. "BUY 10 AAPL @ $190.12"
  await expect(
    page.getByText(new RegExp(`${side} ${qty} ${ticker}`))
  ).toBeVisible({ timeout: 10_000 });
}

test.describe("Fresh start", () => {
  test("shows default watchlist and $10k balance", async ({ page }) => {
    // Portfolio loads async — wait for the API response before asserting balance
    const portfolioResponse = page.waitForResponse("**/api/portfolio");
    await page.goto("/");
    await portfolioResponse;
    // Header shows default portfolio value and cash
    await expect(page.getByText("$10,000.00").first()).toBeVisible();
    // App title renders
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "FinAlly"
    );
  });

  test("prices are streaming via SSE", async ({ page }) => {
    await page.goto("/");
    // Wait for connection status to show connected
    await expect(page.getByText("connected")).toBeVisible({ timeout: 10_000 });
    // At least one ticker should show a numeric price
    await expect(page.locator("td.tabular-nums").first()).not.toHaveText("--", {
      timeout: 10_000,
    });
  });
});

test.describe("Watchlist CRUD", () => {
  test("add and remove a ticker", async ({ page }) => {
    await page.goto("/");

    // Add a ticker
    const input = page.getByPlaceholder("Add ticker");
    await input.fill("SNAP");
    await input.press("Enter");
    await expect(page.getByText("SNAP")).toBeVisible({ timeout: 5_000 });

    // Remove the ticker
    const snapRow = page.locator("tr", { hasText: "SNAP" });
    await snapRow.getByTitle("Remove").click();
    await expect(page.getByText("SNAP")).not.toBeVisible({ timeout: 5_000 });
  });
});

test.describe("Trading", () => {
  test("buy shares: cash decreases and position appears", async ({ page }) => {
    await page.goto("/");
    await waitForPrices(page);

    // Capture initial cash balance
    const cashEl = cashLocator(page);
    const initialCashText = await cashEl.innerText();
    const initialCash = parseDollar(initialCashText);

    // Execute a BUY order: 10 shares of AAPL
    await executeTrade(page, "AAPL", 10, "BUY");

    // Portfolio refreshes immediately after trade — wait for cash to change
    await expect(cashEl).not.toHaveText(initialCashText, { timeout: 10_000 });

    // Cash should have decreased (spent money buying shares)
    const newCash = parseDollar(await cashEl.innerText());
    expect(newCash).toBeLessThan(initialCash);

    // AAPL should appear in the Positions panel
    // Panel title "Positions" is rendered inside an h2; parent div is the panel
    const positionsPanel = page.locator("h2", { hasText: "Positions" }).locator("..");
    await expect(positionsPanel.getByText("AAPL")).toBeVisible({
      timeout: 10_000,
    });
  });

  test("sell shares: cash increases and position quantity decreases", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForPrices(page);

    const cashEl = cashLocator(page);

    // First buy 10 AAPL to establish a position
    const cashBeforeBuyText = await cashEl.innerText();
    await executeTrade(page, "AAPL", 10, "BUY");
    await expect(cashEl).not.toHaveText(cashBeforeBuyText, { timeout: 10_000 });
    const cashAfterBuyText = await cashEl.innerText();
    expect(parseDollar(cashAfterBuyText)).toBeLessThan(parseDollar(cashBeforeBuyText));

    // Now sell 5 of the 10 AAPL shares
    await executeTrade(page, "AAPL", 5, "SELL");

    // Cash should increase after the sell
    await expect(cashEl).not.toHaveText(cashAfterBuyText, { timeout: 10_000 });
    const cashAfterSell = parseDollar(await cashEl.innerText());
    expect(cashAfterSell).toBeGreaterThan(parseDollar(cashAfterBuyText));

    // AAPL position should show 5 shares remaining
    const positionsPanel = page.locator("h2", { hasText: "Positions" }).locator("..");
    const appleRow = positionsPanel.locator("tr", { hasText: "AAPL" });
    // Qty column is the second td (index 1, after ticker)
    await expect(appleRow.locator("td").nth(1)).toHaveText("5", {
      timeout: 10_000,
    });
  });
});

test.describe("Portfolio visualization", () => {
  test("heatmap panel renders", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Portfolio Heatmap")).toBeVisible();
  });

  test("P&L panel renders", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("P&L")).toBeVisible();
  });
});

test.describe("AI Chat", () => {
  test("send a message and get a response", async ({ page }) => {
    await page.goto("/");

    // Chat panel should be visible
    await expect(page.getByText("AI Chat")).toBeVisible();

    // Empty state message
    await expect(
      page.getByText("Ask about stocks, trade, or manage your watchlist.")
    ).toBeVisible();

    // Type and send a message
    const chatInput = page.getByPlaceholder("Message...");
    await chatInput.fill("What stocks should I buy?");
    await page.getByRole("button", { name: "Send" }).click();

    // User message should appear
    await expect(
      page.getByText("What stocks should I buy?")
    ).toBeVisible();

    // Wait for assistant response (mocked or real)
    await expect(
      page.locator(".bg-bg-secondary.text-text-primary").first()
    ).toBeVisible({ timeout: 15_000 });
  });

  test("chat panel collapses and expands", async ({ page }) => {
    await page.goto("/");

    // Collapse
    await page.getByLabel("Collapse chat").click();
    await expect(page.getByText("AI Chat")).not.toBeVisible();

    // Expand
    await page.getByLabel("Expand chat").click();
    await expect(page.getByText("AI Chat")).toBeVisible();
  });
});

test.describe("SSE resilience", () => {
  test("reconnects and prices resume after disconnect", async ({ page }) => {
    await page.goto("/");
    // Wait for initial connection and at least one price
    await waitForPrices(page);

    const firstPriceCell = page.locator("td.tabular-nums").first();

    // Simulate disconnect by going offline (triggers EventSource onerror reliably)
    await page.context().setOffline(true);

    // Should show reconnecting state
    await expect(page.getByText("reconnecting")).toBeVisible({
      timeout: 10_000,
    });

    // Restore connection
    await page.context().setOffline(false);

    // Should reconnect successfully
    await expect(page.getByText("connected")).toBeVisible({ timeout: 15_000 });

    // Prices should still be visible (not "--") — previous values preserved
    await expect(firstPriceCell).not.toHaveText("--", { timeout: 5_000 });

    // Prices should actively update — the simulator fires every 0.5s,
    // so within 10s we should see at least one price change, confirming SSE is flowing
    const priceSnapshot = await firstPriceCell.innerText();
    await expect(firstPriceCell).not.toHaveText(priceSnapshot, {
      timeout: 10_000,
    });
  });
});
