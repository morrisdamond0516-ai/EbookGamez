/**
 * Compare local Cursor drafts vs live production.
 * Treat FULL titles as distinct books (extended titles ≠ short titles).
 *
 * Focus: titles that were waiting locally (thin/empty) but live already completed,
 * plus live-only titles, plus same-base-name collisions.
 *
 *   npx tsx --import ./script/load-env.ts script/_tmp-compare-local-vs-live-waiting.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import pg from "pg";

const LIVE = (process.env.SYNC_BASE_URL || process.env.REPLIT_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error("ADMIN_PASSWORD required");

type Row = {
  id: number;
  title: string;
  status: string;
  genre: string;
  words: number;
  hasCover: boolean;
};

function normTitle(t: string): string {
  return String(t || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/** Base name before first colon / emdash subtitle — for collision warnings only. */
function baseName(t: string): string {
  return normTitle(t)
    .split(/[:–—|]/)[0]
    .trim();
}

function isWaitingLocal(r: Row): boolean {
  if (r.words >= 5000) return false;
  // placers / incomplete / not yet written
  return ["draft", "outline", "cover_review", "writing", "generating", "queued"].includes(
    String(r.status || "").toLowerCase(),
  ) || r.words < 500;
}

function isSubstantial(words: number): boolean {
  return words >= 5000;
}

async function main() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const localRes = await c.query(`
    SELECT id, title, status, genre,
      CASE WHEN content IS NULL OR trim(content) = '' THEN 0
        ELSE array_length(regexp_split_to_array(trim(content), '\\s+'), 1) END AS words,
      (cover_url IS NOT NULL AND length(cover_url) > 8)
        OR (background_url IS NOT NULL AND length(background_url) > 8) AS "hasCover"
    FROM draft_ebooks
    ORDER BY id
  `);
  await c.end();

  const local: Row[] = localRes.rows.map((r: any) => ({
    id: Number(r.id),
    title: String(r.title || ""),
    status: String(r.status || ""),
    genre: String(r.genre || ""),
    words: Number(r.words || 0),
    hasCover: !!r.hasCover,
  }));

  console.log(`Local drafts: ${local.length}`);
  console.log(`Live base: ${LIVE}`);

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

  const draftsRes = await fetch(`${LIVE}/api/content-studio/drafts?status=all&limit=5000`, {
    headers: { "x-admin-token": token },
  });
  if (!draftsRes.ok) {
    console.error("Live drafts fetch failed", draftsRes.status, await draftsRes.text());
    process.exit(1);
  }
  const liveRaw = await draftsRes.json();
  const liveList = Array.isArray(liveRaw) ? liveRaw : liveRaw.drafts || liveRaw.items || [];
  console.log(`Live drafts returned: ${liveList.length}`);
  if (liveList[0]) {
    console.log("Live sample keys:", Object.keys(liveList[0]).join(", "));
  }

  const live: Row[] = liveList.map((d: any) => {
    const words =
      Number(
        d.contentWordCount ??
          d.content_word_count ??
          d.wordCount ??
          d.word_count ??
          d.words ??
          0,
      ) ||
      (typeof d.content === "string"
        ? d.content.trim().split(/\s+/).filter(Boolean).length
        : 0);
    return {
      id: Number(d.id),
      title: String(d.title || ""),
      status: String(d.status || ""),
      genre: String(d.genre || ""),
      words,
      hasCover: !!(d.coverUrl || d.cover_url || d.backgroundUrl || d.background_url || d.hasCover),
    };
  });

  const localByExact = new Map<string, Row[]>();
  const liveByExact = new Map<string, Row[]>();
  const localById = new Map<number, Row>();
  const liveById = new Map<number, Row>();

  for (const r of local) {
    localById.set(r.id, r);
    const k = normTitle(r.title);
    if (!localByExact.has(k)) localByExact.set(k, []);
    localByExact.get(k)!.push(r);
  }
  for (const r of live) {
    liveById.set(r.id, r);
    const k = normTitle(r.title);
    if (!liveByExact.has(k)) liveByExact.set(k, []);
    liveByExact.get(k)!.push(r);
  }

  // 1) Local waiting / thin, but live has substantial content for SAME exact title
  const autoCompletedOnLive: Array<{
    exactTitle: string;
    local: Row;
    live: Row;
  }> = [];

  for (const r of local.filter(isWaitingLocal)) {
    const hits = liveByExact.get(normTitle(r.title)) || [];
    for (const L of hits) {
      if (isSubstantial(L.words) && L.words > r.words + 2000) {
        autoCompletedOnLive.push({ exactTitle: r.title, local: r, live: L });
      }
    }
  }

  // 2) Same draft ID exists both places but live is complete and local is not
  const idCompletedOnLive: Array<{ local: Row; live: Row }> = [];
  for (const r of local.filter(isWaitingLocal)) {
    const L = liveById.get(r.id);
    if (L && isSubstantial(L.words) && L.words > r.words + 2000) {
      // only if titles are exact-match OR clearly related — still report title difference
      idCompletedOnLive.push({ local: r, live: L });
    }
  }

  // 3) Live-only exact titles (not present locally at all)
  const liveOnly: Row[] = [];
  for (const r of live) {
    if (!localByExact.has(normTitle(r.title))) liveOnly.push(r);
  }

  // 4) Local-only exact titles with substantial content
  const localOnlySubstantial: Row[] = [];
  for (const r of local) {
    if (isSubstantial(r.words) && !liveByExact.has(normTitle(r.title))) {
      localOnlySubstantial.push(r);
    }
  }

  // 5) Base-name collisions: same base, different full titles (local vs live)
  const baseLocal = new Map<string, Row[]>();
  const baseLive = new Map<string, Row[]>();
  for (const r of local) {
    const b = baseName(r.title);
    if (!b) continue;
    if (!baseLocal.has(b)) baseLocal.set(b, []);
    baseLocal.get(b)!.push(r);
  }
  for (const r of live) {
    const b = baseName(r.title);
    if (!b) continue;
    if (!baseLive.has(b)) baseLive.set(b, []);
    baseLive.get(b)!.push(r);
  }

  const crossBaseCollisions: Array<{
    base: string;
    localTitles: string[];
    liveTitles: string[];
  }> = [];
  for (const [b, locRows] of baseLocal) {
    const liveRows = baseLive.get(b) || [];
    if (!liveRows.length) continue;
    const locTitles = [...new Set(locRows.map((x) => x.title))];
    const liveTitles = [...new Set(liveRows.map((x) => x.title))];
    const locSet = new Set(locTitles.map(normTitle));
    const liveOnlyTitles = liveTitles.filter((t) => !locSet.has(normTitle(t)));
    const liveSet = new Set(liveTitles.map(normTitle));
    const localOnlyTitles = locTitles.filter((t) => !liveSet.has(normTitle(t)));
    if (liveOnlyTitles.length || localOnlyTitles.length) {
      // Only interesting if at least one side has extended/different full title
      if (locTitles.some((t) => normTitle(t) !== b) || liveTitles.some((t) => normTitle(t) !== b)) {
        crossBaseCollisions.push({
          base: b,
          localTitles: locTitles,
          liveTitles: liveTitles,
        });
      }
    }
  }

  // Status summary on live for recent-ish high IDs
  const liveMax = Math.max(0, ...live.map((r) => r.id));
  const localMax = Math.max(0, ...local.map((r) => r.id));
  const liveRecent = live.filter((r) => r.id > localMax - 50 || r.id > liveMax - 80);

  const outDir = path.join(process.cwd(), "tmp");
  fs.mkdirSync(outDir, { recursive: true });
  const report = {
    liveBase: LIVE,
    localCount: local.length,
    liveCount: live.length,
    localMaxId: localMax,
    liveMaxId: liveMax,
    autoCompletedOnLiveExactTitle: autoCompletedOnLive.map((x) => ({
      title: x.exactTitle,
      localId: x.local.id,
      localStatus: x.local.status,
      localWords: x.local.words,
      liveId: x.live.id,
      liveStatus: x.live.status,
      liveWords: x.live.words,
      liveGenre: x.live.genre,
    })),
    sameIdCompletedOnLive: idCompletedOnLive.map((x) => ({
      localId: x.local.id,
      localTitle: x.local.title,
      localStatus: x.local.status,
      localWords: x.local.words,
      liveId: x.live.id,
      liveTitle: x.live.title,
      liveStatus: x.live.status,
      liveWords: x.live.words,
      titlesExactMatch: normTitle(x.local.title) === normTitle(x.live.title),
    })),
    liveOnlyExactTitles: liveOnly
      .filter((r) => isSubstantial(r.words) || ["published", "ready"].includes(r.status))
      .map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        words: r.words,
        genre: r.genre,
      })),
    localOnlySubstantial: localOnlySubstantial.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      words: r.words,
    })),
    baseNameCollisions: crossBaseCollisions.slice(0, 80),
    liveStatusCounts: live.reduce((acc: Record<string, number>, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {}),
    localWaitingCount: local.filter(isWaitingLocal).length,
  };

  const reportPath = path.join(outDir, "local-vs-live-waiting-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log("\n=== SUMMARY ===");
  console.log(`Local waiting/thin: ${report.localWaitingCount}`);
  console.log(
    `Waiting locally but LIVE completed (exact full title): ${report.autoCompletedOnLiveExactTitle.length}`,
  );
  console.log(`Same ID completed on live (local thin): ${report.sameIdCompletedOnLive.length}`);
  console.log(
    `Live-only substantial/published-ready exact titles: ${report.liveOnlyExactTitles.length}`,
  );
  console.log(`Local-only substantial exact titles: ${report.localOnlySubstantial.length}`);
  console.log(`Base-name collisions (different full titles): ${report.baseNameCollisions.length}`);

  console.log("\n=== AUTO-COMPLETED ON LIVE (exact title; local was waiting) ===");
  for (const x of report.autoCompletedOnLiveExactTitle.slice(0, 60)) {
    console.log(
      `  local#${x.localId}(${x.localStatus},${x.localWords}w) → live#${x.liveId}(${x.liveStatus},${x.liveWords}w) | ${x.title.slice(0, 70)}`,
    );
  }
  if (report.autoCompletedOnLiveExactTitle.length > 60) {
    console.log(`  ... +${report.autoCompletedOnLiveExactTitle.length - 60} more`);
  }

  console.log("\n=== SAME ID — LIVE HAS CONTENT LOCAL DOESN'T ===");
  for (const x of report.sameIdCompletedOnLive.slice(0, 40)) {
    console.log(
      `  #${x.localId} local "${x.localTitle.slice(0, 40)}" ${x.localWords}w → live "${x.liveTitle.slice(0, 40)}" ${x.liveWords}w exact=${x.titlesExactMatch}`,
    );
  }

  console.log("\n=== LIVE-ONLY (exact title not on local) — first 40 ===");
  for (const x of report.liveOnlyExactTitles.slice(0, 40)) {
    console.log(`  live#${x.id} [${x.status}] ${x.words}w | ${x.title.slice(0, 70)}`);
  }
  if (report.liveOnlyExactTitles.length > 40) {
    console.log(`  ... +${report.liveOnlyExactTitles.length - 40} more`);
  }

  console.log("\n=== BASE-NAME COLLISIONS (do NOT merge these) — first 25 ===");
  for (const x of report.baseNameCollisions.slice(0, 25)) {
    console.log(`  base: "${x.base}"`);
    console.log(`    local: ${x.localTitles.map((t) => `"${t}"`).join(" || ")}`);
    console.log(`    live:  ${x.liveTitles.map((t) => `"${t}"`).join(" || ")}`);
  }

  console.log(`\nFull JSON: ${reportPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
