import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { sql } from "drizzle-orm";

const titles = [
  "Bookshop on Maple Street",
  "Dancing in the Rain",
  "House That Remembers",
  "Memory Merchant",
  "Neighbor's Lie",
  "Last Upload",
];

async function main() {
  for (const t of titles) {
    const rows = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        status: draftEbooks.status,
        len: sql<number>`length(coalesce(${draftEbooks.content}, ''))`,
      })
      .from(draftEbooks)
      .where(sql`${draftEbooks.title} ilike ${"%" + t + "%"}`)
      .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
      .limit(3);
    console.log(t, rows);
  }
  process.exit(0);
}
main();
