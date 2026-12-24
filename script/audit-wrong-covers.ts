/**
 * Audit live catalog for shared cover URLs (wrong-book covers).
 * Optionally dump local draft covers for known bad titles.
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { ilike, or, sql } from "drizzle-orm";

const LIVE = "https://ebookgamez.com";

async function main() {
  const titles = [
    "Luna and the Starwhale",
    "The Ember Bond",
    "The Dragon Academy Trials",
    "Grade 1 Mathematics",
    "Captain Whiskers",
    "Secret Library",
  ];

  console.log("=== LOCAL DRAFTS ===");
  for (const t of titles) {
    const rows = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        coverUrl: draftEbooks.coverUrl,
        backgroundUrl: draftEbooks.backgroundUrl,
        status: draftEbooks.status,
        genre: draftEbooks.genre,
      })
      .from(draftEbooks)
      .where(ilike(draftEbooks.title, `%${t}%`))
      .limit(8);
    for (const r of rows) {
      console.log(
        JSON.stringify({
          id: r.id,
          status: r.status,
          genre: r.genre,
          title: r.title?.slice(0, 60),
          cover: r.coverUrl,
          bg: r.backgroundUrl,
        }),
      );
    }
  }

  // Also find any local draft whose cover filename matches the stolen ones
  const stolen = [
    "ai-bg-artistic-painterly-1783573412677.png",
    "ai-bg-artistic-painterly-1783573515883.png",
  ];
  console.log("\n=== LOCAL drafts owning stolen filenames ===");
  for (const file of stolen) {
    const rows = await db.execute(sql`
      SELECT id, title, status, cover_url, background_url, genre
      FROM draft_ebooks
      WHERE cover_url LIKE ${"%" + file}
         OR background_url LIKE ${"%" + file}
      ORDER BY id
    `);
    console.log(file, rows.rows ?? rows);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
