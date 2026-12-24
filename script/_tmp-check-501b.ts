import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";

async function main() {
  const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, 301)).limit(1);
  const c = d?.content || "";

  // illustration markers
  const ill = [...c.matchAll(/\[illustration[^\]]*\]/gi)].slice(0, 15);
  console.log("ILLUSTRATION SAMPLES (" + (c.match(/\[illustration/gi) || []).length + " total):");
  for (const m of ill) console.log(" ", m[0].slice(0, 160));

  // underscore runs
  const unders = [...c.matchAll(/_{3,}[^\n]{0,80}/g)].slice(0, 12);
  console.log("\nUNDERSCORE SAMPLES:");
  for (const m of unders) console.log(" ", m[0]);

  // Find recipe-like blocks
  const recipeHeads = c.match(/^### .+/gm) || [];
  console.log("\n### count", recipeHeads.length);
  console.log("sample heads:", recipeHeads.slice(0, 40).join("\n"));

  // Chapters
  const chapters = c.match(/^## .+/gm) || [];
  console.log("\n## chapters/sections", chapters.length);
  console.log(chapters.join("\n"));

  // Does it have actual ingredient lists?
  const bulletProtein = (c.match(/^- .*(chicken|eggs|tofu|yogurt|beef|salmon|beans|lentil|turkey|protein)/gim) || []).length;
  console.log("\ningredient-ish bullets mentioning protein foods:", bulletProtein);

  // Count "Prep time" / "Serves" patterns typical of finished cookbooks
  for (const pat of ["Prep time", "Cook time", "Serves", "Servings", "Calories", "Protein:", "macros", "Ingredients:", "**Ingredients**"]) {
    console.log(pat, (c.match(new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")) || []).length);
  }

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
