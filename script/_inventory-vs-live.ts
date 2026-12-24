/**
 * Full Cursor inventory vs live — what needs push / fix.
 */
import "./load-env.ts";
import pg from "pg";
import {
  assessProdSyncStatus,
  computeDraftProdFingerprint,
  parseProdSyncFromDescription,
} from "../shared/prodSyncMetadata.ts";
import { parseTitleRepairFromDescription } from "../shared/titleRepairMetadata.ts";
import {
  countResolvedIllustrationMarkers,
  countUnprocessedIllustrationMarkers,
} from "../shared/activityBookContent.ts";

const PROD = "https://ebookgamez.com";
const password = process.env.ADMIN_PASSWORD!;
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();

const local = await c.query(`
  SELECT id, status, title, genre, description,
    content, cover_url AS "coverUrl", background_url AS "backgroundUrl",
    CASE WHEN content IS NULL OR trim(content) = '' THEN 0
      ELSE array_length(regexp_split_to_array(trim(content), '\\s+'), 1) END AS words
  FROM draft_ebooks
  ORDER BY id
`);

const published = local.rows.filter((r) => r.status === "published" && Number(r.words) > 100);
const ready = local.rows.filter((r) => r.status === "ready");
const drafts = local.rows.filter((r) => r.status === "draft");
const placers = drafts.filter((r) => Number(r.words) === 0);
const draftsWithContent = drafts.filter((r) => Number(r.words) > 100);

console.log("=== CURSOR INVENTORY ===");
console.log(`Total drafts: ${local.rows.length}`);
console.log(`Published (with content): ${published.length}`);
console.log(`Ready: ${ready.length}`);
console.log(`Draft status: ${drafts.length} (placers/no content: ${placers.length}, with content: ${draftsWithContent.length})`);
console.log(`Max id: ${Math.max(...local.rows.map((r) => r.id))}`);

// Prod sync buckets
const needPush: typeof published = [];
const synced: typeof published = [];
const titleRepair: typeof published = [];
const neverPushed: typeof published = [];
const localChanges: typeof published = [];

for (const d of published) {
  const s = assessProdSyncStatus(d);
  if (s.reason === "title_repair") titleRepair.push(d);
  if (s.reason === "never_pushed") neverPushed.push(d);
  if (s.reason === "local_changes") localChanges.push(d);
  if (s.needsProdPush) needPush.push(d);
  else synced.push(d);
}

console.log("\n=== CURSOR → LIVE PUSH QUEUE ===");
console.log(`Needs push: ${needPush.length}`);
console.log(`  title_repair: ${titleRepair.length}`);
console.log(`  never_pushed: ${neverPushed.length}`);
console.log(`  local_changes: ${localChanges.length}`);
console.log(`Already stamped synced: ${synced.length}`);

if (titleRepair.length) {
  console.log("\nTitle repairs awaiting push:");
  for (const d of titleRepair.slice(0, 40)) {
    const tr = parseTitleRepairFromDescription(d.description);
    console.log(
      `  #${d.id} ${String(d.title).slice(0, 50)} | prev=${(tr?.previousTitles || []).slice(0, 2).join(" / ")}`,
    );
  }
  if (titleRepair.length > 40) console.log(`  ... +${titleRepair.length - 40} more`);
}
if (neverPushed.length) {
  console.log("\nNever pushed:");
  for (const d of neverPushed) console.log(`  #${d.id} ${d.title}`);
}
if (localChanges.length) {
  console.log("\nLocal changes since stamp:");
  for (const d of localChanges.slice(0, 30)) console.log(`  #${d.id} ${String(d.title).slice(0, 55)}`);
  if (localChanges.length > 30) console.log(`  ... +${localChanges.length - 30} more`);
}

// Login to live
const login = await fetch(`${PROD}/api/admin/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ password }),
});
const loginJson = await login.json();
if (!login.ok || !loginJson.token) {
  console.error("Prod login failed", login.status, loginJson);
  process.exit(1);
}
const token = loginJson.token as string;

async function exportTitles(titles: string[]) {
  const all: any[] = [];
  for (let i = 0; i < titles.length; i += 20) {
    const chunk = titles.slice(i, i + 20);
    const res = await fetch(`${PROD}/api/admin/export-drafts-for-pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-token": token },
      body: JSON.stringify({ titles: chunk, limit: 20 }),
      signal: AbortSignal.timeout(180000),
    });
    const json = await res.json();
    all.push(...(json.drafts || []));
  }
  return all;
}

function words(content: string | null | undefined) {
  return String(content || "").trim().split(/\s+/).filter(Boolean).length;
}
function firstChapter(content: string | null | undefined) {
  const m = String(content || "").match(/##\s*Chapter\s+\d+[^\n]*/i);
  return m ? m[0].replace(/\s+/g, " ").slice(0, 70) : "";
}
function md5(s: string) {
  return crypto.createHash("md5").update(s).digest("hex");
}

console.log("\nFetching live copies of Cursor published titles (batched)...");
const liveDrafts = await exportTitles(published.map((d) => d.title));
const liveByTitle = new Map<string, any>();
for (const d of liveDrafts) {
  liveByTitle.set(String(d.title).trim().toLowerCase(), d);
}

const missingOnLive: typeof published = [];
const contentMismatch: Array<{
  id: number;
  title: string;
  localW: number;
  liveW: number;
  liveId: number;
  localCh: string;
  liveCh: string;
  fpLocal: string;
  fpLive: string;
}> = [];
const chapterMismatch: typeof contentMismatch = [];
const okMatch: number[] = [];

for (const d of published) {
  const live = liveByTitle.get(String(d.title).trim().toLowerCase());
  if (!live) {
    missingOnLive.push(d);
    continue;
  }
  const localW = Number(d.words);
  const liveW = words(live.content);
  const localCh = firstChapter(d.content);
  const liveCh = firstChapter(live.content);
  const fpLocal = computeDraftProdFingerprint(d);
  const fpLive = computeDraftProdFingerprint({
    title: live.title,
    content: live.content,
    coverUrl: live.coverUrl,
    backgroundUrl: live.backgroundUrl,
  });
  const row = {
    id: d.id,
    title: d.title,
    localW,
    liveW,
    liveId: Number(live.liveDraftId ?? live.id),
    localCh,
    liveCh,
    fpLocal,
    fpLive,
  };
  if (localCh && liveCh && localCh !== liveCh) {
    chapterMismatch.push(row);
  }
  // Significant content drift
  if (Math.abs(localW - liveW) > 800 || (localCh && liveCh && localCh !== liveCh)) {
    contentMismatch.push(row);
  } else {
    okMatch.push(d.id);
  }
}

console.log("\n=== LIVE vs CURSOR (published) ===");
console.log(`Found on live by title: ${published.length - missingOnLive.length}/${published.length}`);
console.log(`Missing on live: ${missingOnLive.length}`);
console.log(`Content/chapter drift (worth re-push): ${contentMismatch.length}`);
console.log(`Looks aligned: ${okMatch.length}`);

if (missingOnLive.length) {
  console.log("\nMISSING ON LIVE (must push):");
  for (const d of missingOnLive) {
    console.log(`  #${d.id} ${d.words}w | ${d.title}`);
  }
}

if (contentMismatch.length) {
  console.log("\nCONTENT DRIFT (Cursor vs live — consider re-push):");
  // sort by abs word diff
  contentMismatch.sort((a, b) => Math.abs(b.localW - b.liveW) - Math.abs(a.localW - a.liveW));
  for (const r of contentMismatch.slice(0, 40)) {
    console.log(
      `  Cursor#${r.id}→live#${r.liveId} Δw=${r.localW - r.liveW} (${r.localW} vs ${r.liveW}) | ${String(r.title).slice(0, 45)}`,
    );
    if (r.localCh !== r.liveCh) {
      console.log(`    Cursor ch: ${r.localCh}`);
      console.log(`    Live   ch: ${r.liveCh}`);
    }
  }
  if (contentMismatch.length > 40) console.log(`  ... +${contentMismatch.length - 40} more`);
}

// Illustration health on need-push / mismatch set
const focusIds = new Set([
  ...needPush.map((d) => d.id),
  ...missingOnLive.map((d) => d.id),
  ...contentMismatch.map((d) => d.id),
]);
console.log("\n=== ILLUSTRATION CHECK (focus set) ===");
let pendingIllus = 0;
for (const d of published) {
  if (!focusIds.has(d.id)) continue;
  const pend = countUnprocessedIllustrationMarkers(d.content || "");
  const res = countResolvedIllustrationMarkers(d.content || "");
  if (pend > 0) {
    pendingIllus++;
    console.log(`  #${d.id} pendingIllus=${pend} resolved=${res} | ${String(d.title).slice(0, 40)}`);
  }
}
if (!pendingIllus) console.log("No pending illustration markers in focus set.");

// Placers that must NOT be pushed
console.log("\n=== DO NOT PUSH (cover-only placers) ===");
console.log(`${placers.length} drafts with 0 words — leave as draft (ids ${placers[0]?.id ?? "?"}–${placers[placers.length - 1]?.id ?? "?"})`);

// Recommended push list
const pushIds = new Set<number>();
for (const d of needPush) pushIds.add(d.id);
for (const d of missingOnLive) pushIds.add(d.id);
// For content mismatch: only if Cursor is clearly the better/newer source
// Include mismatches where Cursor has MORE words or chapter mismatch
for (const r of contentMismatch) {
  if (r.localCh !== r.liveCh || r.localW > r.liveW + 500) pushIds.add(r.id);
}

const pushList = published.filter((d) => pushIds.has(d.id));
console.log("\n=== RECOMMENDED PUSH TO PRODUCTION ===");
console.log(`Count: ${pushList.length}`);
console.log(`IDs: ${pushList.map((d) => d.id).join(", ")}`);
for (const d of pushList.slice(0, 50)) {
  const s = assessProdSyncStatus(d);
  console.log(`  #${d.id} [${s.reason}] ${d.words}w | ${String(d.title).slice(0, 50)}`);
}
if (pushList.length > 50) console.log(`  ... +${pushList.length - 50} more`);

console.log("\n=== REPLIT NOTE ===");
console.log("Replit cannot 'inherit' Cursor IDs via normal pull from live (live has different IDs).");
console.log("To make Replit match Cursor IDs: restore Replit DB from a Cursor dump, OR pull from Cursor");
console.log("after Cursor→live is clean, accepting live IDs — title is the sync key.");
console.log("Safest now: 1) push Cursor→live for recommended set 2) Replit Pull from Live by title.");

await c.end();
