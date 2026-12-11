/**
 * One-off reconcile of existing drift between published drafts and their linked storefront books (LOCAL DB).
 * New changes sync automatically via the trigger in server/bookSyncTrigger.ts; this repairs what happened before it existed.
 *
 *   node script/run-tsx.mjs script/reconcile-catalog-from-drafts.ts             # report only
 *   node script/run-tsx.mjs script/reconcile-catalog-from-drafts.ts --apply     # fix TITLES
 *   ... --apply --covers                                                         # also fix covers (store cover := draft cover)
 */
import "./load-env.ts";
import pg from "pg";
const apply = process.argv.includes("--apply");
const covers = process.argv.includes("--covers");
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const { rows } = await c.query(`
  select d.id draft_id, d.title dtitle, d.cover_url dcover, b.id book_id, b.title btitle, b.cover_url bcover
  from draft_ebooks d join books b on b.source_draft_id = d.id
  where d.status='published'
    and (lower(btrim(d.title)) <> lower(btrim(b.title)) or (d.cover_url is not null and btrim(d.cover_url) <> '' and d.cover_url <> b.cover_url))
  order by d.id`);
console.log(`linked pairs with drift: ${rows.length}`);
for (const r of rows) {
  const t = r.dtitle.trim().toLowerCase() !== r.btitle.trim().toLowerCase();
  const cv = r.dcover && r.dcover !== r.bcover;
  console.log(`  draft #${r.draft_id} -> book #${r.book_id}:${t ? ` TITLE "${r.btitle.slice(0, 30)}" => "${r.dtitle.slice(0, 30)}"` : ""}${cv ? ` COVER ${String(r.bcover).split("/").pop()} => ${String(r.dcover).split("/").pop()}` : ""}`);
}
if (apply) {
  let n = 0;
  for (const r of rows) {
    const t = r.dtitle.trim().toLowerCase() !== r.btitle.trim().toLowerCase();
    const cv = covers && r.dcover && r.dcover !== r.bcover;
    if (!t && !cv) continue;
    await c.query(`update books set title = $1, cover_url = case when $3::boolean then $2 else cover_url end where id = $4`, [t ? r.dtitle : r.btitle, r.dcover, !!cv, r.book_id]);
    await c.query(`insert into book_change_log(draft_id, field, old_value, new_value) values ($1,'storefront_synced',null,$2)`, [r.draft_id, `reconcile: ${t ? "title" : ""}${t && cv ? "+" : ""}${cv ? "cover" : ""} -> book #${r.book_id}`]);
    n++;
  }
  console.log(`fixed ${n} catalog book(s)${covers ? "" : " (titles only; add --covers to also sync covers)"}`);
} else console.log("\n(report only — add --apply)");
await c.end();
