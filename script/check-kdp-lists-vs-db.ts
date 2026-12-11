/**
 * Compare the hand-written KDP lists (draftId + title) with the database, and optionally fix the titles in the files.
 *   node script/run-tsx.mjs script/check-kdp-lists-vs-db.ts          # report
 *   node script/run-tsx.mjs script/check-kdp-lists-vs-db.ts --apply  # rewrite stale titles in the source files
 * Titles that differ only by trailing truncation in the lists (list shortened the title on purpose) are reported, not changed,
 * unless the DB title is not a prefix-extension of the list title.
 */
import "./load-env.ts";
import fs from "fs";
import pg from "pg";
const apply = process.argv.includes("--apply");
const files = ["shared/kdpQueues.ts", "shared/kdpBookPack.ts"];
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const { rows } = await pool.query(`select id,title,status from draft_ebooks`);
const byId = new Map(rows.map((r) => [r.id, r]));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
let stale = 0, ok = 0, missing = 0, changed = 0;
for (const f of files) {
  let src = fs.readFileSync(f, "utf8");
  const re = /draftId:\s*(\d+)\s*,([^\n]*?)title:\s*"((?:[^"\\]|\\.)*)"/g;
  const edits: { from: string; to: string }[] = [];
  for (const m of src.matchAll(re)) {
    const id = Number(m[1]);
    const listTitle = m[3].replace(/\\"/g, '"');
    const d = byId.get(id);
    if (!d) { missing++; console.log(`  ${f}: draft #${id} "${listTitle.slice(0, 40)}" — NOT IN DB`); continue; }
    if (norm(d.title) === norm(listTitle) || norm(d.title).startsWith(norm(listTitle)) || norm(listTitle).startsWith(norm(d.title))) { ok++; continue; }
    stale++;
    console.log(`  ${f}: draft #${id} [${d.status}] list "${listTitle.slice(0, 50)}"  ->  DB "${d.title.slice(0, 50)}"`);
    edits.push({ from: m[0], to: m[0].replace(/title:\s*"((?:[^"\\]|\\.)*)"/, `title: ${JSON.stringify(d.title)}`) });
  }
  if (apply && edits.length) { for (const e of edits) src = src.replace(e.from, e.to); fs.writeFileSync(f, src); changed += edits.length; }
}
console.log(`\nmatching: ${ok}, stale: ${stale}, not in DB: ${missing}${apply ? `, rewritten: ${changed}` : "  (report only; add --apply)"}`);
await pool.end();
