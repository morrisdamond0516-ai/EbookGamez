/**
 * Lighter inventory: Cursor push queue + live check only for books that need work.
 */
import "./load-env.ts";
import pg from "pg";
import {
  assessProdSyncStatus,
  computeDraftProdFingerprint,
} from "../shared/prodSyncMetadata.ts";
import { parseTitleRepairFromDescription } from "../shared/titleRepairMetadata.ts";
import { countUnprocessedIllustrationMarkers } from "../shared/activityBookContent.ts";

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
const placers = local.rows.filter((r) => r.status === "draft" && Number(r.words) === 0);
const ready = local.rows.filter((r) => r.status === "ready");

type Row = (typeof published)[0];
const titleRepair: Row[] = [];
const neverPushed: Row[] = [];
const localChanges: Row[] = [];
const synced: Row[] = [];

for (const d of published) {
  const s = assessProdSyncStatus(d);
  if (s.reason === "title_repair") titleRepair.push(d);
  else if (s.reason === "never_pushed") neverPushed.push(d);
  else if (s.reason === "local_changes") localChanges.push(d);
  else synced.push(d);
}

const needPush = [...titleRepair, ...neverPushed, ...localChanges];

console.log("=== CURSOR INVENTORY ===");
console.log(`Total rows: ${local.rows.length} | maxId=${Math.max(...local.rows.map((r) => r.id))}`);
console.log(`Published+content: ${published.length}`);
console.log(`Ready: ${ready.length}`);
console.log(`Cover-only placers (draft/0w): ${placers.length} (ids ${placers[0]?.id}–${placers.at(-1)?.id})`);
console.log(`\n=== PUSH QUEUE (from Cursor PROD_SYNC stamps) ===`);
console.log(`Need push: ${needPush.length}`);
console.log(`  title_repair: ${titleRepair.length}`);
console.log(`  never_pushed: ${neverPushed.length}`);
console.log(`  local_changes: ${localChanges.length}`);
console.log(`Synced stamp: ${synced.length}`);

if (titleRepair.length) {
  console.log("\nTitle repairs:");
  for (const d of titleRepair) {
    const tr = parseTitleRepairFromDescription(d.description);
    console.log(`  #${d.id} ${String(d.title).slice(0, 55)}`);
    if (tr?.previousTitles?.length) console.log(`     was: ${tr.previousTitles.slice(0, 2).join(" | ")}`);
  }
}
if (neverPushed.length) {
  console.log("\nNever pushed:");
  for (const d of neverPushed) console.log(`  #${d.id} ${d.title}`);
}
if (localChanges.length) {
  console.log("\nLocal changes since last push stamp:");
  for (const d of localChanges) console.log(`  #${d.id} ${d.words}w | ${String(d.title).slice(0, 55)}`);
}

// Focus set for live verify: needPush + schoolbooks 728-747 (even if stamped)
const focus = new Map<number, Row>();
for (const d of needPush) focus.set(d.id, d);
for (const d of published) {
  if (d.id >= 728 && d.id <= 747) focus.set(d.id, d);
}

console.log(`\n=== LIVE VERIFY (focus ${focus.size} books only) ===`);
const login = await fetch(`${PROD}/api/admin/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ password }),
});
const { token } = await login.json();
if (!token) {
  console.error("login failed");
  process.exit(1);
}

function firstCh(content: string | null | undefined) {
  const m = String(content || "").match(/##\s*Chapter\s+\d+[^\n]*/i);
  return m ? m[0].replace(/\s+/g, " ").slice(0, 70) : "";
}
function wcount(content: string | null | undefined) {
  return String(content || "").trim().split(/\s+/).filter(Boolean).length;
}

const titles = [...focus.values()].map((d) => d.title);
const liveByTitle = new Map<string, any>();
for (let i = 0; i < titles.length; i += 15) {
  const chunk = titles.slice(i, i + 15);
  process.stdout.write(`  fetching live batch ${i / 15 + 1}/${Math.ceil(titles.length / 15)}...\n`);
  const res = await fetch(`${PROD}/api/admin/export-drafts-for-pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-admin-token": token },
    body: JSON.stringify({ titles: chunk, limit: 20 }),
    signal: AbortSignal.timeout(180000),
  });
  const json = await res.json();
  for (const d of json.drafts || []) {
    liveByTitle.set(String(d.title).trim().toLowerCase(), d);
  }
}

const missing: Row[] = [];
const drift: Array<{ id: number; liveId: number; title: string; dW: number; localCh: string; liveCh: string }> = [];
const aligned: number[] = [];

for (const d of focus.values()) {
  const live = liveByTitle.get(String(d.title).trim().toLowerCase());
  if (!live) {
    missing.push(d);
    continue;
  }
  const lw = Number(d.words);
  const pw = wcount(live.content);
  const lc = firstCh(d.content);
  const pc = firstCh(live.content);
  const badChapter = lc && pc && lc !== pc;
  const badWords = Math.abs(lw - pw) > 800;
  if (badChapter || badWords) {
    drift.push({
      id: d.id,
      liveId: Number(live.liveDraftId ?? live.id),
      title: d.title,
      dW: lw - pw,
      localCh: lc,
      liveCh: pc,
    });
  } else {
    aligned.push(d.id);
  }
}

console.log(`Focus aligned with live: ${aligned.length}`);
console.log(`Missing on live: ${missing.length}`);
for (const d of missing) console.log(`  MISSING #${d.id} ${d.title}`);
console.log(`Content drift: ${drift.length}`);
for (const r of drift) {
  console.log(`  Cursor#${r.id}→live#${r.liveId} Δw=${r.dW} | ${String(r.title).slice(0, 45)}`);
  if (r.localCh !== r.liveCh) {
    console.log(`    Cursor: ${r.localCh}`);
    console.log(`    Live:   ${r.liveCh}`);
  }
}

// Pending illus on need-push
console.log("\n=== PENDING ILLUSTRATIONS on need-push? ===");
let anyPend = false;
for (const d of needPush) {
  const p = countUnprocessedIllustrationMarkers(d.content || "");
  if (p > 0) {
    anyPend = true;
    console.log(`  #${d.id} pending=${p}`);
  }
}
if (!anyPend) console.log("None — safe to push.");

const pushIds = [...new Set([...needPush.map((d) => d.id), ...missing.map((d) => d.id), ...drift.map((d) => d.id)])].sort(
  (a, b) => a - b,
);
console.log("\n=== RECOMMENDED PUSH LIST ===");
console.log(`Count: ${pushIds.length}`);
console.log(`IDs: ${pushIds.join(", ")}`);
for (const id of pushIds) {
  const d = published.find((x) => x.id === id)!;
  const s = assessProdSyncStatus(d);
  console.log(`  #${id} [${s.reason}] ${d.words}w | ${String(d.title).slice(0, 50)}`);
}

console.log("\n=== DO NOT PUSH ===");
console.log(`${placers.length} cover-only placers (748+ school/college covers without content)`);

console.log("\n=== REPLIT ID MATCHING ===");
console.log("Pull-from-live cannot copy Cursor IDs (live has different IDs).");
console.log("To make Replit use Cursor IDs: restore Replit from a Cursor DB dump after live is updated,");
console.log("OR keep title-based sync and stop expecting ID parity.");
console.log("Recommended order: Cursor → push live → Replit Pull from Live (by title).");

await c.end();
