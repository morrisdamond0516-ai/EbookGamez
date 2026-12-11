/**
 * Make LOCAL match the live cleanup: delete the local `duplicate` drafts whose old-title live drafts were deleted.
 * (Live cleanup = script/cleanup-live-stale-title-copies.ts; its backup folder lists exactly which live drafts were removed.)
 *
 *   node script/run-tsx.mjs script/align-local-with-live-cleanup.ts --backup=tmp/live-stale-backup-<ts>          # report
 *   node script/run-tsx.mjs script/align-local-with-live-cleanup.ts --backup=tmp/live-stale-backup-<ts> --apply  # full-row backup + delete
 *
 * Local drafts with status 'duplicate' whose title is NOT in that live backup (e.g. the 4 still referenced by live store books)
 * are left alone, so local and live end up with the same draft count and the same remaining duplicates.
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import pg from "pg";
const apply = process.argv.includes("--apply");
const dir = process.argv.find((a) => a.startsWith("--backup="))?.slice(9);
if (!dir) throw new Error("pass --backup=<live backup folder>");
const deletedLiveTitles = new Set(
  fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => String(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).title).toLowerCase().trim()),
);
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const total = (await c.query(`select count(*)::int n from draft_ebooks`)).rows[0].n;
const byStatus = (await c.query(`select status, count(*)::int n from draft_ebooks group by 1 order by 2 desc`)).rows;
console.log(`local total drafts: ${total}`, Object.fromEntries(byStatus.map((r) => [r.status, r.n])));
const { rows: dups } = await c.query(`select * from draft_ebooks where status='duplicate'`);
const del = dups.filter((d) => deletedLiveTitles.has(d.title.toLowerCase().trim()));
const keep = dups.filter((d) => !deletedLiveTitles.has(d.title.toLowerCase().trim()));
console.log(`live backup lists ${deletedLiveTitles.size} deleted live drafts; local duplicates: ${dups.length} -> delete ${del.length}, keep ${keep.length}`);
keep.forEach((d) => console.log(`  keep #${d.id} "${d.title}" (still on live)`));
if (apply) {
  const f = `tmp/local-stale-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  fs.writeFileSync(f, JSON.stringify(del));
  const ids = del.map((d) => d.id);
  const r = await c.query(`delete from draft_ebooks where id = any($1) and status='duplicate'`, [ids]);
  console.log(`deleted ${r.rowCount} local drafts; full-row backup: ${f}`);
  console.log(`local total drafts now: ${(await c.query(`select count(*)::int n from draft_ebooks`)).rows[0].n}`);
}
await c.end();
