/**
 * Retire stale OLD-TITLE copies of renamed books (status -> "duplicate"), LOCAL DB only.
 *
 * A stray is a draft whose title equals a `previousTitles` entry of another draft (the renamed original),
 * with >= MIN_OVERLAP paragraph overlap against that original. Strays are NEVER deleted:
 *   - status is set to "duplicate" (no pipeline publishes/pushes that status)
 *   - a ---DUPLICATE_OF--- marker records the original id/title, the previous status and the date
 *   - previous status + description are backed up to tmp/retire-stale-copies-backup-<ts>.json
 *
 *   node script/run-tsx.mjs script/retire-stale-title-copies.ts            # dry run
 *   node script/run-tsx.mjs script/retire-stale-title-copies.ts --apply
 *   node script/run-tsx.mjs script/retire-stale-title-copies.ts --undo=tmp/retire-stale-copies-backup-....json
 */
import "./load-env.ts";
import fs from "fs";
import crypto from "crypto";
import pg from "pg";
import { parseTitleRepairFromDescription } from "../shared/titleRepairMetadata";

const MIN_OVERLAP = 0.9;
const apply = process.argv.includes("--apply");
const undoArg = process.argv.find((a) => a.startsWith("--undo="));
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

if (undoArg) {
  const backup: { id: number; status: string; description: string | null }[] = JSON.parse(fs.readFileSync(undoArg.slice(7), "utf8"));
  for (const b of backup) await pool.query(`update draft_ebooks set status=$1, description=$2 where id=$3`, [b.status, b.description, b.id]);
  console.log(`restored ${backup.length} drafts`);
  await pool.end();
  process.exit(0);
}

const md5 = (s: string) => crypto.createHash("md5").update(s).digest("hex");
const paras = (c: string) => new Set(c.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim().toLowerCase()).filter((p) => p.length > 80).map(md5));
const { rows } = await pool.query(`select id,title,status,description,content from draft_ebooks`);
const byPrev = new Map<string, any>();
for (const r of rows) for (const p of parseTitleRepairFromDescription(r.description)?.previousTitles || []) byPrev.set(p.toLowerCase().trim(), r);

const plan: { stray: any; orig: any; overlap: number }[] = [];
const skipped: string[] = [];
for (const s of rows) {
  if (s.status !== "published") continue;
  const orig = byPrev.get(s.title.toLowerCase().trim());
  if (!orig || orig.id === s.id) continue;
  if (!s.content || !orig.content) { skipped.push(`#${s.id}: missing content`); continue; }
  const ps = paras(s.content), po = paras(orig.content);
  let sh = 0; for (const x of ps) if (po.has(x)) sh++;
  const overlap = sh / Math.min(ps.size, po.size || 1);
  if (overlap < MIN_OVERLAP) { skipped.push(`#${s.id} "${s.title.slice(0, 40)}" vs original #${orig.id}: overlap ${Math.round(overlap * 100)}% < ${MIN_OVERLAP * 100}% — NOT retired`); continue; }
  plan.push({ stray: s, orig, overlap });
}
console.log(`strays to retire: ${plan.length}`);
for (const p of plan) console.log(`  #${p.stray.id} "${p.stray.title.slice(0, 40)}" -> copy of #${p.orig.id} "${p.orig.title.slice(0, 40)}" (${Math.round(p.overlap * 100)}% shared)`);
if (skipped.length) { console.log("skipped:"); skipped.forEach((x) => console.log("  " + x)); }
if (!apply) { console.log("\n(dry run — add --apply)"); await pool.end(); process.exit(0); }

const ts = new Date().toISOString().replace(/[:.]/g, "-");
const file = `tmp/retire-stale-copies-backup-${ts}.json`;
fs.writeFileSync(file, JSON.stringify(plan.map((p) => ({ id: p.stray.id, status: p.stray.status, description: p.stray.description }))));
console.log(`\nbackup: ${file}`);
for (const p of plan) {
  const marker = `---DUPLICATE_OF---\n${JSON.stringify({ originalId: p.orig.id, originalTitle: p.orig.title, previousStatus: p.stray.status, retiredAt: new Date().toISOString(), reason: "stale old-title copy of a renamed book" })}\n---END_DUPLICATE_OF---`;
  const desc = `${(p.stray.description || "").trim()}\n\n${marker}`.trim();
  await pool.query(`update draft_ebooks set status='duplicate', description=$1 where id=$2`, [desc, p.stray.id]);
}
console.log(`retired ${plan.length} drafts (status=duplicate). Undo: --undo=${file}`);
await pool.end();
