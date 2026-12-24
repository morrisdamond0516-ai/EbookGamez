import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { sql, eq } from "drizzle-orm";

const candidates = [
  "Letters Across the Lavender Fields",
  "Lighthouse Keeper's Promise",
  "Last Transmission from Colony Seven",
  "Readathon Rivals",
  "Afterlight",
  "Fated Threads",
  "Time Traveler's Heart",
  "Branchpoint Reverie",
];

async function main() {
  for (const t of candidates) {
    const drafts = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        status: draftEbooks.status,
        genre: draftEbooks.genre,
        cover: draftEbooks.coverUrl,
        len: sql<number>`length(coalesce(${draftEbooks.content}, ''))`,
      })
      .from(draftEbooks)
      .where(sql`${draftEbooks.title} ilike ${"%" + t + "%"}`)
      .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
      .limit(1);

    const d = drafts[0];
    if (!d) {
      console.log(t, "NO DRAFT");
      continue;
    }
    const [book] = await db
      .select({ id: books.id, title: books.title, visible: books.visible })
      .from(books)
      .where(sql`${books.title} ilike ${"%" + t + "%"}`)
      .limit(1);

    const contentRow = await db.select({ content: draftEbooks.content }).from(draftEbooks).where(eq(draftEbooks.id, d.id)).limit(1);
    const c = contentRow[0]?.content || "";
    const chapters = [...new Set([...c.matchAll(/^#{1,3}\s*Chapter\s+(\d+)/gim)].map((m) => +m[1]))].sort((a, b) => a - b);
    const ending = c.slice(-180).replace(/\s+/g, " ");
    console.log(`\n${d.title}`);
    console.log(`  draft=${d.id} catalog=${book?.id ?? "?"} visible=${book?.visible} genre=${d.genre} words~${Math.round(Number(d.len) / 6)} cover=${!!d.cover}`);
    console.log(`  chapters=${chapters[0]}-${chapters[chapters.length - 1]} (${chapters.length} nums)`);
    console.log(`  end: ${ending}`);
  }
  process.exit(0);
}
main();
