import { test, expect, type Page } from "@playwright/test";
import { resetDb } from "./global-setup";

// Helper: wait for SSE connection and at least one price to appear
async function waitForPrices(page: Page): Promise<void> {
  await expect(page.getByText("connected")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("td.tabular-nums").first()).not.toHaveText("--", {
    timeout: 10_000,
  });
}

// Helper: wait for the portfolio API to load and cash to render as non-zero
async function waitForPortfolio(page: Page): Promise<void> {
  const cashEl = page.locator("header span.font-bold:not(.text-accent-blue)");
  // Cash starts at $0.00 while loading; wait for it to reflect the real balance
  await expect(cashEl).not.toHaveText("$0.00", { timeout: 10_000 });
}

// Helper: get the cash balance span from the header
function cashLocator(page: Page) {
  // Portfolio value has text-accent-blue; Cash balance does not
  return page.locator("header span.font-bold:not(.text-accent-blue)");
}

// Helper: parse dollar string like "$9,234.56" to number
function parseDollar(text: string): number {
  return parseFloat(text.replace(/[$,]/g, ""));
}

// Helper: execute a trade via the TradeBar; waits for the API response
async function executeTrade(
  page: Page,
  ticker: string,
  qty: number,
  side: "BUY" | "SELL"
): Promise<void> {
  const tradeResponse = page.waitForResponse("**/api/portfolio/trade");
  await page.getByPlaceholder("Ticker", { exact: true }).fill(ticker);
  await page.getByPlaceholder("Qty").fill(String(qty));
  await page.getByRole("button", { name: side }).click();
  const resp = await tradeResponse;
  if (!resp.ok()) {
    throw new Error(`Trade failed ${resp.status()}: ${await resp.text()}`);
  }
}

test.describe("Fresh start", () => {
  test("shows default watchlist and $10k balance", async ({ page }) => {
    // Set up response waiter before navigation so we don't miss it
    const portfolioResponse = page.waitForResponse("**/api/portfolio");
    await page.goto("/");
    await portfolioResponse;
    // React re-renders asynchronously after the API responds — allow time
    await expect(page.getByText("$10,000.00").first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "FinAlly"
    );
  });

  test("prices are streaming via SSE", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("connected")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("td.tabular-nums").first()).not.toHaveText("--", {
      timeout: 10_000,
    });
  });
});

test.describe("Watchlist CRUD", () => {
  test("add and remove a ticker", async ({ page }) => {
    await page.goto("/");

    const input = page.getByPlaceholder("Add ticker");
    await input.fill("SNAP");
    await input.press("Enter");
    await expect(page.getByText("SNAP")).toBeVisible({ timeout: 5_000 });

    const snapRow = page.locator("tr", { hasText: "SNAP" });
    await snapRow.getByTitle("Remove").click();
    await expect(page.getByText("SNAP")).not.toBeVisible({ timeout: 5_000 });
  });
});

test.describe("Trading", () => {
  test.beforeEach(() => resetDb());

  test("buy shares: cash decreases and position appears", async ({ page }) => {
    await page.goto("/");
    // Wait for both SSE prices and portfolio cash to be loaded
    await waitForPrices(page);
    await waitForPortfolio(page);

    const cashEl = cashLocator(page);
    const initialCash = parseDollar(await cashEl.innerText());

    await executeTrade(page, "AAPL", 10, "BUY");

    // Portfolio auto-refreshes after trade; wait for cash to update
    await expect(async () => {
      const newCash = parseDollar(await cashEl.innerText());
      expect(newCash).toBeLessThan(initialCash);
    }).toPass({ timeout: 10_000 });

    // AAPL should appear in the Positions panel
    const positionsPanel = page
      .locator("h2", { hasText: "Positions" })
      .locator("..");
    await expect(positionsPanel.getByText("AAPL")).toBeVisible({
      timeout: 10_000,
    });
  });

  test("sell shares: cash increases and position quantity decreases", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForPrices(page);
    await waitForPortfolio(page);

    const cashEl = cashLocator(page);

    // Establish a position: buy 10 AAPL
    const cashBeforeBuy = parseDollar(await cashEl.innerText());
    await executeTrade(page, "AAPL", 10, "BUY");
    await expect(async () => {
      expect(parseDollar(await cashEl.innerText())).toBeLessThan(cashBeforeBuy);
    }).toPass({ timeout: 10_000 });
    const cashAfterBuy = parseDollar(await cashEl.innerText());

    // Sell 5 shares
    await executeTrade(page, "AAPL", 5, "SELL");
    await expect(async () => {
      expect(parseDollar(await cashEl.innerText())).toBeGreaterThan(cashAfterBuy);
    }).toPass({ timeout: 10_000 });

    // Position should show 5 shares remaining
    const positionsPanel = page
      .locator("h2", { hasText: "Positions" })
      .locator("..");
    const appleRow = positionsPanel.locator("tr", { hasText: "AAPL" });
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

    await expect(page.getByText("AI Chat")).toBeVisible();
    await expect(
      page.getByText("Ask about stocks, trade, or manage your watchlist.")
    ).toBeVisible();

    const chatInput = page.getByPlaceholder("Message...");
    await chatInput.fill("What stocks should I buy?");
    await page.getByRole("button", { name: "Send" }).click();

    await expect(page.getByText("What stocks should I buy?")).toBeVisible();

    await expect(
      page.locator(".bg-bg-secondary.text-text-primary").first()
    ).toBeVisible({ timeout: 15_000 });
  });

  test("chat panel collapses and expands", async ({ page }) => {
    await page.goto("/");

    await page.getByLabel("Collapse chat").click();
    await expect(page.getByText("AI Chat")).not.toBeVisible();

    await page.getByLabel("Expand chat").click();
    await expect(page.getByText("AI Chat")).toBeVisible();
  });
});

test.describe("SSE resilience", () => {
  test("prices stream continuously", async ({ page }) => {
    await page.goto("/");
    await waitForPrices(page);

    // Simulator fires every 500ms; verify at least one price change within 5s
    const firstPriceCell = page.locator("td.tabular-nums").first();
    const snapshot = await firstPriceCell.innerText();
    await expect(firstPriceCell).not.toHaveText(snapshot, { timeout: 5_000 });

    // Connection remains live
    await expect(page.getByText("connected")).toBeVisible();
  });
});
