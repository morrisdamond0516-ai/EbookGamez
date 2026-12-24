import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { ilike } from "drizzle-orm";

const LIVE = "https://ebookgamez.com";
const titles = [
  "The Ember Bond",
  "The Neighbor's Lie",
  "The Last Upload",
  "Grade 2 Mathematics",
  "Kindergarten Science",
  "Grade 1 Reading",
];

const all = await (await fetch(`${LIVE}/api/books?limit=1000`)).json();
const books = Array.isArray(all) ? all : all.books || [];

console.log("=== LIVE ===");
for (const t of titles) {
  for (const b of books.filter((x: any) => (x.title || "").includes(t))) {
    console.log(
      JSON.stringify({
        id: b.id,
        genre: b.genre,
        cover: (b.coverUrl || "").split("/").pop(),
        title: b.title,
      }),
    );
  }
}

console.log("\n=== LOCAL DRAFTS ===");
for (const t of ["Ember Bond", "Neighbor", "Last Upload"]) {
  const rows = await db
    .select({
      id: draftEbooks.id,
      title: draftEbooks.title,
      genre: draftEbooks.genre,
      coverUrl: draftEbooks.coverUrl,
      status: draftEbooks.status,
    })
    .from(draftEbooks)
    .where(ilike(draftEbooks.title, `%${t}%`))
    .limit(5);
  console.log(JSON.stringify(rows, null, 2));
}
