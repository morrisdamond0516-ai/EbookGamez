/**
 * Find children's / middle-grade fiction with covers for KDP shortlist.
 *   npx tsx --import ./script/load-env.ts script/_tmp-find-kids-books.ts
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { sql } from "drizzle-orm";

async function main() {
  // Genre distribution for kid-related
  const genres = await db.execute(sql`
    SELECT genre, COUNT(*)::int AS n
    FROM draft_ebooks
    WHERE genre ILIKE '%child%'
       OR genre ILIKE '%kid%'
       OR genre ILIKE '%picture%'
       OR genre ILIKE '%middle%'
       OR genre ILIKE '%juvenile%'
       OR genre ILIKE '%young%'
       OR genre ILIKE '%fairy%'
       OR genre ILIKE '%bedtime%'
       OR genre = 'Fantasy'
       OR genre ILIKE '%adventure%'
    GROUP BY genre
    ORDER BY n DESC
    LIMIT 40
  `);
  console.log("=== RELATED GENRES ===");
  console.log(genres.rows ?? genres);

  const rows = await db.execute(sql`
    SELECT
      d.id,
      d.title,
      d.genre,
      d.status,
      CASE WHEN d.cover_url IS NOT NULL AND LENGTH(d.cover_url) > 10 THEN true ELSE false END AS has_cover,
      LEFT(d.cover_url, 80) AS cover_snip,
      LENGTH(COALESCE(d.content, ''))::int AS content_len,
      LENGTH(COALESCE(d.outline, ''))::int AS outline_len,
      LEFT(REGEXP_REPLACE(COALESCE(d.description, ''), E'\\s+', ' ', 'g'), 140) AS desc_snip,
      (SELECT b.id FROM books b WHERE b.title = d.title LIMIT 1) AS book_id
    FROM draft_ebooks d
    WHERE (
      d.genre ILIKE '%child%'
      OR d.genre ILIKE '%kid%'
      OR d.genre ILIKE '%picture%'
      OR d.genre ILIKE '%middle grade%'
      OR d.genre ILIKE '%juvenile%'
      OR d.genre ILIKE '%early reader%'
      OR d.genre ILIKE '%young reader%'
      OR d.genre ILIKE '%fairy%'
      OR d.genre ILIKE '%bedtime%'
      OR d.title ILIKE '%for kids%'
      OR d.title ILIKE '%children%'
      OR d.title ILIKE '%ages %'
      OR d.description ILIKE '%ages 4%'
      OR d.description ILIKE '%ages 5%'
      OR d.description ILIKE '%ages 6%'
      OR d.description ILIKE '%ages 7%'
      OR d.description ILIKE '%ages 8%'
      OR d.description ILIKE '%ages 9%'
      OR d.description ILIKE '%ages 10%'
      OR d.description ILIKE '%picture book%'
      OR d.description ILIKE '%middle grade%'
      OR d.description ILIKE '%for children%'
      OR d.description ILIKE '%young readers%'
      OR d.topic ILIKE '%children%'
      OR d.topic ILIKE '%kids%'
      OR d.topic ILIKE '%middle grade%'
      OR d.topic ILIKE '%picture book%'
    )
    ORDER BY
      CASE
        WHEN d.status = 'published' THEN 0
        WHEN d.status = 'ready' THEN 1
        ELSE 2
      END,
      LENGTH(COALESCE(d.content, '')) DESC
    LIMIT 100
  `);

  console.log("\n=== CANDIDATES ===");
  const list = (rows.rows ?? rows) as any[];
  for (const r of list) {
    console.log(
      `#${r.id} [${r.status}] ${r.genre} | cover=${r.has_cover} content=${r.content_len} book=${r.book_id ?? "-"}`,
    );
    console.log(`  ${r.title}`);
    console.log(`  ${r.desc_snip || "(no desc)"}`);
  }
  console.log(`\nTotal: ${list.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
