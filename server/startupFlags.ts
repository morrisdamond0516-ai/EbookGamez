/**
 * Auto-resume is a feature the ADMIN controls from the app (Content Studio -> "Auto-resume" card):
 *   - Switch "Resume on server restart": stored in the database (app_settings), OFF by default.
 *     While OFF, nothing generates by itself when the server boots (deploy / publish / restart / crash).
 *   - "Resume now" button: runs a resume once, only when clicked (server/resumeControl.ts).
 *
 * Why OFF by default: the old behaviour resumed everything on every boot in production — all unfinished dialogue,
 * every book with unresolved [ILLUSTRATION:] markers — and cost ~$300 before anyone noticed.
 *
 * DISABLE_STARTUP_AUTO_RESUME=true (env) is a hard override that forces OFF regardless of the switch (used for local dev).
 */
import pg from "pg";

const KEY = "startup_auto_resume";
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

/** Call once at startup, BEFORE any boot-time resume decision. */
export async function loadStartupAutoResumeSetting(): Promise<boolean> {
  try {
    switchOn = await withClient(async (c) => (await c.query(`SELECT value FROM app_settings WHERE key = $1`, [KEY])).rows[0]?.value === "on");
  } catch (e: any) {
    switchOn = false; // on any doubt: OFF
    console.error("[Startup] Could not read auto-resume setting — treating as OFF:", e.message);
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
}

export function getStartupAutoResumeState(): { onRestart: boolean; forcedOffByEnv: boolean; loaded: boolean } {
  const forcedOffByEnv = process.env.DISABLE_STARTUP_AUTO_RESUME === "true";
  return { onRestart: switchOn && !forcedOffByEnv, forcedOffByEnv, loaded };
}

/** True unless the admin turned the switch on in the app. */
export function isStartupAutoResumeDisabled(): boolean {
  return !getStartupAutoResumeState().onRestart;
}
