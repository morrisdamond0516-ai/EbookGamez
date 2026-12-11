/**
 * Remove stale OLD-TITLE duplicate drafts from the LIVE site (Replit).
 *
 * Source of truth: local drafts with status "duplicate" carrying a ---DUPLICATE_OF--- marker
 * (created by script/retire-stale-title-copies.ts). For each, the matching LIVE draft is the one whose
 * title equals the old (stray) title.
 *
 *   node script/run-tsx.mjs script/cleanup-live-stale-title-copies.ts            # dry run, GET only
 *   node script/run-tsx.mjs script/cleanup-live-stale-title-copies.ts --apply    # backup + DELETE on live
 *
 * A live draft is deleted ONLY when ALL hold:
 *   1. exactly one live draft has the old title, and it is NOT the same draft as the renamed original;
 *   2. the renamed (new-title) live draft exists, is published and is on the live storefront;
 *   3. >= 90% paragraph overlap between the two (no unique text is lost);
 *   4. no live storefront book references the old draft via sourceDraftId or has the old title.
 * Full JSON of every deleted live draft is saved to tmp/live-stale-backup-<ts>/ first.
 */
import "./load-env.ts";
import fs from "fs";
import crypto from "crypto";
import pg from "pg";

const LIVE = process.env.LIVE_BASE_URL || "https://EbookGamez.replit.app";
const apply = process.argv.includes("--apply");
const key = (t: string) => String(t).toLowerCase().trim();
const md5 = (s: string) => crypto.createHash("md5").update(s).digest("hex");
const paras = (c: string) => new Set(String(c || "").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim().toLowerCase()).filter((p) => p.length > 80).map(md5));

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const { rows } = await pool.query(`select id,title,description from draft_ebooks where status='duplicate' and description like '%---DUPLICATE_OF---%' order by id`);
await pool.end();

const lr = await fetch(`${LIVE}/api/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }), signal: AbortSignal.timeout(20000) });
if (!lr.ok) throw new Error(`live login ${lr.status}`);
const { token } = (await lr.json()) as { token: string };
const H = { "x-admin-token": token };

const dr: any = await (await fetch(`${LIVE}/api/content-studio/drafts?status=all&limit=2000`, { headers: H, signal: AbortSignal.timeout(120000) })).json();
const liveDrafts: any[] = Array.isArray(dr) ? dr : dr.drafts ?? [];
const br: any = await (await fetch(`${LIVE}/api/books?limit=3000`, { signal: AbortSignal.timeout(120000) })).json();
const liveBooks: any[] = Array.isArray(br) ? br : br.books ?? [];
console.log(`live drafts ${liveDrafts.length}, live storefront books ${liveBooks.length}, local retired copies ${rows.length}`);
const hasSourceField = liveBooks.some((b) => "sourceDraftId" in b);
console.log(`live /api/books exposes sourceDraftId: ${hasSourceField}`);

const booksByTitle = new Set(liveBooks.map((b) => key(b.title)));
const booksBySrc = new Set(liveBooks.map((b) => b.sourceDraftId).filter((x) => x != null));

type Plan = { oldLiveId: number; title: string; newLiveId: number; overlap: number };
const plan: Plan[] = [];
const refused: string[] = [];
for (const r of rows) {
  const marker = JSON.parse(r.description.match(/---DUPLICATE_OF---\s*([\s\S]*?)\s*---END_DUPLICATE_OF---/)![1]);
  const oldMatches = liveDrafts.filter((d) => key(d.title) === key(r.title));
  const newMatches = liveDrafts.filter((d) => key(d.title) === key(marker.originalTitle));
  const why = (m: string) => refused.push(`"${r.title.slice(0, 40)}": ${m}`);
  if (oldMatches.length !== 1) { why(`${oldMatches.length} live drafts with the old title (need exactly 1)`); continue; }
  if (newMatches.length !== 1) { why(`${newMatches.length} live drafts with the renamed title (need exactly 1)`); continue; }
  const o = oldMatches[0], n = newMatches[0];
  if (o.id === n.id) { why("old and renamed are the same live draft"); continue; }
  if (n.status !== "published" || !booksByTitle.has(key(marker.originalTitle))) { why("renamed version is not published on the live storefront"); continue; }
  if (booksByTitle.has(key(r.title))) { why("old title IS on the live storefront"); continue; }
  if (booksBySrc.has(o.id)) { why(`a live store book references draft #${o.id} via sourceDraftId`); continue; }
  const [ro, rn] = await Promise.all([
    fetch(`${LIVE}/api/content-studio/drafts/${o.id}`, { headers: H, signal: AbortSignal.timeout(60000) }).then((x) => x.json()) as Promise<any>,
    fetch(`${LIVE}/api/content-studio/drafts/${n.id}`, { headers: H, signal: AbortSignal.timeout(60000) }).then((x) => x.json()) as Promise<any>,
  ]);
  const po = paras(ro.content), pn = paras(rn.content);
  let sh = 0; for (const x of po) if (pn.has(x)) sh++;
  const overlap = sh / Math.min(po.size, pn.size || 1);
  if (!po.size || !pn.size || overlap < 0.9) { why(`overlap with renamed live draft only ${Math.round(overlap * 100)}%`); continue; }
  plan.push({ oldLiveId: o.id, title: r.title, newLiveId: n.id, overlap });
}
console.log(`\nSAFE to delete on live: ${plan.length}`);
for (const p of plan) console.log(`  live draft #${p.oldLiveId} "${p.title.slice(0, 40)}"  (copy of live #${p.newLiveId}, ${Math.round(p.overlap * 100)}% shared)`);
if (refused.length) { console.log(`\nREFUSED (left alone): ${refused.length}`); refused.forEach((x) => console.log("  " + x)); }

if (!apply) { console.log("\n(dry run — nothing written to live. Add --apply to back up and delete.)"); process.exit(0); }

const ts = new Date().toISOString().replace(/[:.]/g, "-");
const dir = `tmp/live-stale-backup-${ts}`;
fs.mkdirSync(dir, { recursive: true });
let deleted = 0, failed = 0;
for (const p of plan) {
  const full = await (await fetch(`${LIVE}/api/content-studio/drafts/${p.oldLiveId}`, { headers: H, signal: AbortSignal.timeout(60000) })).json();
  fs.writeFileSync(`${dir}/live-draft-${p.oldLiveId}.json`, JSON.stringify(full));
  const del = await fetch(`${LIVE}/api/content-studio/drafts/${p.oldLiveId}`, { method: "DELETE", headers: H, signal: AbortSignal.timeout(60000) });
  if (del.ok) { deleted++; console.log(`  deleted live #${p.oldLiveId} "${p.title.slice(0, 40)}"`); }
  else { failed++; console.log(`  FAILED live #${p.oldLiveId}: ${del.status}`); if (failed >= 2) { console.log("two failures — stopping"); break; } }
}
console.log(`\nbackup of deleted live drafts: ${dir}\ndeleted ${deleted}, failed ${failed}`);
