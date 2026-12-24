import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { sql } from "drizzle-orm";
import fs from "fs";
import path from "path";

async function main() {
  const drafts = await db
    .select()
    .from(draftEbooks)
    .where(sql`${draftEbooks.title} ilike ${"%High-Protein Meal Prep%"}`)
    .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
    .limit(5);

  for (const d of drafts) {
    const c = d.content || "";
    console.log("=== draft", d.id, d.status, d.title);
    console.log("chars", c.length, "words", c.trim().split(/\s+/).filter(Boolean).length);

    const markers = [
      "PLACEHOLDER",
      "TODO",
      "TBD",
      "[illustration",
      "Lorem",
      "FIXME",
      "coming soon",
      "insert recipe",
      "XXX",
      "___",
      "{{",
      "[IMAGE",
      "write recipe",
      "recipe here",
      "N/A",
    ];
    for (const m of markers) {
      const re = new RegExp(m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      const hits = c.match(re);
      if (hits) console.log("  marker", JSON.stringify(m), hits.length);
    }

    // Count recipe-like headings
    const h2 = (c.match(/^## .+/gm) || []).length;
    const h3 = (c.match(/^### .+/gm) || []).length;
    const ingredients = (c.match(/ingredients/gi) || []).length;
    const instructions = (c.match(/instructions|directions|method/gi) || []).length;
    console.log({ h2, h3, ingredients, instructions });

    console.log("\n--- FIRST 1200 chars ---\n");
    console.log(c.slice(0, 1200));
    console.log("\n--- SAMPLE mid book ---\n");
    console.log(c.slice(Math.floor(c.length / 2), Math.floor(c.length / 2) + 800));
  }

  // Also peek at exported epub folder / pdf if present
  const packDirs = [
    "tmp/kdp-pack/01-high-protein-meal-prep-cookbook-for-busy-people",
    "tmp/kdp-pack/09-high-protein-meal-prep-cookbook-for-busy-people",
  ];
  for (const dir of packDirs) {
    const abs = path.join(process.cwd(), dir);
    if (!fs.existsSync(abs)) continue;
    console.log("\nPACK", dir, fs.readdirSync(abs));
    for (const sub of ["ebook", "paperback"]) {
      const p = path.join(abs, sub);
      if (fs.existsSync(p)) console.log(" ", sub, fs.readdirSync(p));
    }
  }

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
