import "./load-env.ts";
import pg from "pg";

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();

const links = [
  [596, 669],
  [600, 670],
  [605, 671],
  [611, 672],
  [653, 674],
  [665, 675],
];

console.log("Shell catalog → draft (must match title + have content):");
for (const [bookId, expectDraft] of links) {
  const r = await c.query(
    `SELECT b.id AS book_id, b.title AS book_title, b.source_draft_id,
            d.id AS draft_id, d.title AS draft_title, d.status,
            CASE WHEN d.content IS NULL OR trim(d.content)='' THEN 0
              ELSE array_length(regexp_split_to_array(trim(d.content),'\\s+'),1) END AS words
     FROM books b
     LEFT JOIN draft_ebooks d ON d.id = b.source_draft_id
     WHERE b.id = $1`,
    [bookId],
  );
  const row = r.rows[0];
  const ok =
    row &&
    Number(row.source_draft_id) === expectDraft &&
    Number(row.words) >= 5000 &&
    String(row.book_title).toLowerCase().includes(String(row.draft_title || "").toLowerCase().split(":")[0].slice(0, 20));
  console.log(
    `${ok ? "OK" : "BAD"} book#${bookId} → draft#${row?.source_draft_id} (expect ${expectDraft}) ${row?.words}w | ${String(row?.book_title).slice(0, 40)} / ${String(row?.draft_title).slice(0, 40)}`,
  );
}

const neighbor = await c.query(
  `SELECT id, title, source_draft_id FROM books WHERE lower(title) LIKE '%neighbor%lie%' OR id = 711 OR source_draft_id = 708`,
);
console.log("\nNeighbor's Lie catalog rows:");
for (const r of neighbor.rows) console.log(r);

await c.end();
