import { execSync } from "child_process";

const PYTHON_SCRIPT = `
import sqlite3, os
db = sqlite3.connect(os.environ.get('DB_PATH', 'db/finally.db'))
db.execute("UPDATE users_profile SET cash_balance = 10000.0 WHERE id = 'default'")
db.execute("DELETE FROM positions WHERE user_id = 'default'")
db.execute("DELETE FROM trades WHERE user_id = 'default'")
db.execute("DELETE FROM portfolio_snapshots WHERE user_id = 'default'")
db.execute("DELETE FROM chat_messages WHERE user_id = 'default'")
db.commit()
print('DB reset OK')
`.trim();

function buildResetCmd(): string {
  const b64 = Buffer.from(PYTHON_SCRIPT).toString("base64");
  return `docker exec finally python3 -c "import base64; exec(base64.b64decode('${b64}').decode())"`;
}

export function resetDb(): void {
  try {
    const out = execSync(buildResetCmd(), { encoding: "utf8" });
    console.log("[db-reset]", out.trim());
  } catch (e) {
    console.warn("[db-reset] failed (container may not be running):", e);
  }
}

export default function globalSetup() {
  resetDb();
}
