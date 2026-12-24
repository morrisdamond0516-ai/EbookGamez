import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { sql } from "drizzle-orm";

const qs = [
  "ADHD",
  "Kindergarten Reading",
  "Grade 1 Mathematics",
  "Watercolor Painting",
  "Plumbing Fundamentals",
  "HVAC Fundamentals",
  "Kawaii",
  "High-Protein High-Fiber",
];

async function main() {
  for (const q of qs) {
    const rows = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        status: draftEbooks.status,
        len: sql<number>`length(coalesce(${draftEbooks.content}, ''))`,
        genre: draftEbooks.genre,
      })
      .from(draftEbooks)
      .where(sql`${draftEbooks.title} ilike ${"%" + q + "%"}`)
      .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
      .limit(4);
    console.log("\n" + q);
    for (const r of rows) console.log(`  #${r.id} ${r.len} ${r.status} ${r.genre} | ${r.title}`);
    if (!rows.length) console.log("  (none)");
  }
  process.exit(0);
}
main();
