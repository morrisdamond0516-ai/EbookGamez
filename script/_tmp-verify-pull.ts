import "./load-env.ts";
import pg from "pg";

const ids = [669, 675, 784, 823, 825, 842, 752, 804];
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const r = await c.query(
  `SELECT id, title, status,
     CASE WHEN content IS NULL OR trim(content)='' THEN 0
     ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words
   FROM draft_ebooks WHERE id = ANY($1::int[]) ORDER BY id`,
  [ids],
);
for (const row of r.rows) {
  console.log(`#${row.id} ${row.status} ${row.words}w | ${String(row.title).slice(0, 65)}`);
}
const all = await c.query(
  `SELECT count(*)::int AS n FROM draft_ebooks
   WHERE id = ANY($1::int[]) AND (content IS NULL OR length(trim(content)) < 500)`,
  [ids],
);
console.log("still thin among spot ids:", all.rows[0].n);
await c.end();
