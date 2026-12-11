/**
 * Hard daily limit on paid OpenAI calls, counted in the DATABASE (so server restarts cannot reset it).
 *
 * Imported FIRST in server/index.ts: it patches the OpenAI SDK prototypes, so EVERY client in the app
 * (contentStudio, routes, repair jobs, catalog copy, ...) is covered without editing each call site.
 *
 *   images (generate/edit/variations)  MAX_IMAGE_CALLS_PER_DAY   default 200
 *   text   (chat/responses)            MAX_TEXT_CALLS_PER_DAY    default 4000
 *
 * When the day's limit is reached, further calls throw a clear error instead of spending money.
 * Raise the env var on purpose if you really are doing a big manual run. AI_SPEND_GUARD=off disables it (not recommended).
 * Read usage: GET /api/admin/ai-usage
 */
import OpenAI from "openai";
import pg from "pg";

const LIMITS: Record<"image" | "text", () => number> = {
  image: () => Number(process.env.MAX_IMAGE_CALLS_PER_DAY || 200),
  text: () => Number(process.env.MAX_TEXT_CALLS_PER_DAY || 4000),
};

let pool: pg.Pool | null = null;
let tableReady: Promise<void> | null = null;
function getPool(): pg.Pool {
  if (!pool) pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  return pool;
}
function ensureTable(): Promise<void> {
  tableReady ||= getPool()
    .query(`CREATE TABLE IF NOT EXISTS ai_usage_log (
              day date NOT NULL,
              kind text NOT NULL,
              calls integer NOT NULL DEFAULT 0,
              PRIMARY KEY (day, kind)
            )`)
    .then(() => undefined);
  return tableReady;
}

export class AiSpendLimitError extends Error {
  constructor(kind: string, used: number, limit: number) {
    super(
      `AI spend guard: ${used} ${kind} calls already made today (daily limit ${limit}). ` +
        `Generation is paused to protect your OpenAI balance. Raise ${kind === "image" ? "MAX_IMAGE_CALLS_PER_DAY" : "MAX_TEXT_CALLS_PER_DAY"} to continue.`,
    );
    this.name = "AiSpendLimitError";
  }
}

const warned = new Set<string>();
async function countCall(kind: "image" | "text"): Promise<void> {
  if (process.env.AI_SPEND_GUARD === "off") return;
  try {
    await ensureTable();
    const limit = LIMITS[kind]();
    const { rows } = await getPool().query(
      `INSERT INTO ai_usage_log(day, kind, calls) VALUES (current_date, $1, 1)
       ON CONFLICT (day, kind) DO UPDATE SET calls = ai_usage_log.calls + 1
       RETURNING calls`,
      [kind],
    );
    const used: number = rows[0].calls;
    if (used > limit) {
      if (!warned.has(kind)) { warned.add(kind); console.error(`[SpendGuard] ${kind} limit ${limit}/day reached — blocking further ${kind} calls today`); }
      throw new AiSpendLimitError(kind, used - 1, limit);
    }
    if (used === Math.floor(limit * 0.8)) console.warn(`[SpendGuard] ${kind} calls at 80% of the daily limit (${used}/${limit})`);
  } catch (e) {
    if (e instanceof AiSpendLimitError) throw e;
    console.error("[SpendGuard] usage counter unavailable (allowing call):", (e as Error).message); // fail open: DB trouble must not stop the app
  }
}

function patch(proto: any, method: string, kind: "image" | "text") {
  const original = proto?.[method];
  if (typeof original !== "function" || original.__spendGuarded) return;
  const wrapped = async function (this: unknown, ...args: any[]) {
    await countCall(kind);
    return original.apply(this, args);
  };
  (wrapped as any).__spendGuarded = true;
  proto[method] = wrapped;
}

const O: any = OpenAI;
patch(O.Images?.prototype, "generate", "image");
patch(O.Images?.prototype, "edit", "image");
patch(O.Images?.prototype, "createVariation", "image");
patch(O.Chat?.Completions?.prototype, "create", "text");
patch(O.Responses?.prototype, "create", "text");

export async function getAiUsage(days = 14) {
  await ensureTable();
  const { rows } = await getPool().query(
    `SELECT to_char(day,'YYYY-MM-DD') AS day, kind, calls FROM ai_usage_log WHERE day > current_date - $1::int ORDER BY day DESC, kind`,
    [days],
  );
  return { limits: { image: LIMITS.image(), text: LIMITS.text() }, usage: rows };
}
