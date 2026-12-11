/**
 * Make each draft's outline "## Title" match the draft title (the draft title is authoritative).
 *   node script/run-tsx.mjs script/fix-outline-titles.ts          # report
 *   node script/run-tsx.mjs script/fix-outline-titles.ts --apply
 * Only the title line of the outline is edited. Backup of old outlines: tmp/outline-title-backup-<ts>.json
 */
import "./load-env.ts";
import fs from "fs";
import pg from "pg";
import { replaceOutlineTitle } from "../server/titleMismatchUtils";
const apply = process.argv.includes("--apply");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const { rows } = await pool.query(`select id,title,outline from draft_ebooks where outline is not null and outline <> '' and status in ('published','ready')`);
const alnum = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const cur = (o: string) => o.match(/##\s*Title\s*\n+\s*\*\*(.+?)\*\*/)?.[1]?.trim() ?? null;
const todo: { id: number; title: string; from: string; outline: string; next: string; kind: string }[] = [];
for (const r of rows) {
  const t = cur(r.outline);
  if (!t || t === r.title.trim()) continue;
  const next = replaceOutlineTitle(r.outline, r.title);
  if (!next || next === r.outline) continue;
  todo.push({ id: r.id, title: r.title, from: t, outline: r.outline, next, kind: alnum(t) === alnum(r.title) ? "punctuation only" : "DIFFERENT TITLE" });
}
console.log(`outline titles to align: ${todo.length} (${todo.filter((x) => x.kind === "DIFFERENT TITLE").length} genuinely different)`);
for (const x of todo.filter((y) => y.kind === "DIFFERENT TITLE")) console.log(`  #${x.id} outline "${x.from.slice(0, 50)}"  ->  "${x.title.slice(0, 50)}"`);
if (apply && todo.length) {
  const f = `tmp/outline-title-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  fs.writeFileSync(f, JSON.stringify(todo.map((x) => ({ id: x.id, outline: x.outline }))));
  for (const x of todo) await pool.query(`update draft_ebooks set outline=$1 where id=$2`, [x.next, x.id]);
  console.log(`updated ${todo.length}; backup ${f}`);
} else if (!apply) console.log("(report only; add --apply)");
await pool.end();
