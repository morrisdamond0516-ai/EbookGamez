/**
 * ONE admin-controlled switch for ALL unattended writing: "Allow overnight / unattended writing".
 * Stored in the database (app_settings), OFF by default, changed only by the admin in the app
 * (Content Studio -> Auto-resume card). While OFF:
 *   - nothing resumes by itself when the server boots (deploy / publish / restart / crash);
 *   - the overnight pipeline refuses to start;
 *   - generation only happens when the admin clicks a button ("Resume now", generate, etc.).
 *
 * There is intentionally NO environment-variable override: a hidden setting that silently decides whether the app spends
 * money is exactly what caused a ~$300 surprise. The switch in the app is the only control.
 */
import pg from "pg";

const KEY = "startup_auto_resume"; // key kept for continuity with the earlier release
let switchOn = false; // loaded from the database at startup
let loaded = false;

async function withClient<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query(`CREATE TABLE IF NOT EXISTS app_settings (key text PRIMARY KEY, value text NOT NULL, updated_at timestamp NOT NULL DEFAULT now())`);
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** Call once at startup, BEFORE any boot-time resume decision. On any doubt the answer is OFF. */
export async function loadStartupAutoResumeSetting(): Promise<boolean> {
  try {
    switchOn = await withClient(async (c) => (await c.query(`SELECT value FROM app_settings WHERE key = $1`, [KEY])).rows[0]?.value === "on");
  } catch (e: any) {
    switchOn = false;
    console.error("[Startup] Could not read the unattended-writing switch — treating as OFF:", e.message);
  }
  loaded = true;
  return switchOn;
}

export async function setStartupAutoResume(on: boolean): Promise<void> {
  await withClient((c) =>
    c.query(
      `INSERT INTO app_settings(key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [KEY, on ? "on" : "off"],
    ),
  );
  switchOn = on;
  loaded = true;
  console.log(`[Settings] Unattended / overnight writing switched ${on ? "ON" : "OFF"} by admin`);
}

export function getStartupAutoResumeState(): { onRestart: boolean; loaded: boolean } {
  return { onRestart: switchOn, loaded };
}

/** True unless the admin turned the switch on in the app. */
export function isStartupAutoResumeDisabled(): boolean {
  return !switchOn;
}

/** Overnight pipeline / any unattended chain must check this first. */
export function isUnattendedWritingAllowed(): boolean {
  return switchOn;
}
