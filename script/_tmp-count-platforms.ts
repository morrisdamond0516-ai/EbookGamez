/**
 * Compare draft status totals: Cursor local DB vs live production Content Studio.
 *
 *   node script/run-tsx.mjs script/_tmp-count-platforms.ts
 */
import "./load-env.ts";
import pg from "pg";

const LIVE = (process.env.SYNC_BASE_URL || process.env.REPLIT_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error("ADMIN_PASSWORD required");

function summarize(rows: any[], label: string) {
  const byStatus: Record<string, number> = {};
  let total = 0;
  let readySubstantial = 0;
  let publishedSubstantial = 0;
  let empty = 0;
  let maxId = 0;
  for (const d of rows) {
    total++;
    const status = String(d.status || "?");
    byStatus[status] = (byStatus[status] || 0) + 1;
    const words = Number(d.contentWordCount ?? d.content_word_count ?? d.words ?? 0);
    const id = Number(d.id || 0);
    if (id > maxId) maxId = id;
    if (words < 100) empty++;
    if (status === "ready" && words >= 5000) readySubstantial++;
    if (status === "published" && words >= 5000) publishedSubstantial++;
  }
  console.log(`\n=== ${label} ===`);
  console.log({
    totalDraftRows: total,
    maxDraftId: maxId,
    byStatus,
    emptyOrThinRows: empty,
    readyWithContent: readySubstantial,
    publishedWithContent: publishedSubstantial,
  });
  return { total, maxId, byStatus, empty, readySubstantial, publishedSubstantial };
}

async function main() {
  // Cursor local
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const local = await c.query(`
    SELECT id, status,
      CASE WHEN content IS NULL OR trim(content)='' THEN 0
        ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words
    FROM draft_ebooks
  `);
  const localMapped = local.rows.map((r) => ({
    id: r.id,
    status: r.status,
    contentWordCount: Number(r.words),
  }));
  const cursor = summarize(localMapped, `CURSOR local DB`);

  // Live production
  const login = await fetch(`${LIVE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const loginJson = await login.json();
  if (!login.ok || !loginJson.token) {
    console.error("Live login failed", login.status, loginJson);
    process.exit(1);
  }
  const token = loginJson.token as string;
  const res = await fetch(`${LIVE}/api/content-studio/drafts?status=all&limit=5000`, {
    headers: { "x-admin-token": token },
  });
  if (!res.ok) {
    console.error("Live drafts failed", res.status, await res.text());
    process.exit(1);
  }
  const liveRaw = await res.json();
  const liveList = Array.isArray(liveRaw) ? liveRaw : liveRaw.drafts || [];
  const live = summarize(liveList, `LIVE ${LIVE}`);

  console.log("\n=== WHY THEY DIFFER ===");
  console.log(`Cursor total ${cursor.total} vs Live total ${live.total} (Δ ${live.total - cursor.total})`);
  console.log(`Cursor ready(content) ${cursor.readySubstantial} vs Live ready(content) ${live.readySubstantial}`);
  console.log(`Cursor max id ${cursor.maxId} vs Live max id ${live.maxId}`);
  console.log(`
These are SEPARATE databases:
  • Cursor  = your local Postgres (this machine)
  • Live/Replit production site = ebookgamez.com DB
  • Replit IDE workspace DB (if different from production) can be a THIRD copy

Draft IDs are NOT shared across DBs. Pulling content updates Cursor rows by exact title;
it does NOT make the three databases have identical row counts or identical IDs.

Ready counts differ when each DB has a different set of status='ready' rows.
`);

  // Title-set overlap
  const localTitles = new Set(
    (
      await c.query(`SELECT lower(trim(title)) AS t FROM draft_ebooks`)
    ).rows.map((r: any) => r.t),
  );
  const liveTitles = new Set(liveList.map((d: any) => String(d.title || "").trim().toLowerCase()));
  let both = 0;
  let liveOnly = 0;
  let cursorOnly = 0;
  for (const t of liveTitles) if (localTitles.has(t)) both++;
  else liveOnly++;
  for (const t of localTitles) if (!liveTitles.has(t)) cursorOnly++;
  console.log("Exact-title overlap:");
  console.log({ both, liveOnlyExactTitles: liveOnly, cursorOnlyExactTitles: cursorOnly });

  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
