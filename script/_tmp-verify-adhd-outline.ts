import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";

async function main() {
  const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, 369)).limit(1);
  if (!d) {
    console.log("missing");
    process.exit(1);
  }
  const outline = d.outline || "";
  console.log("outline length", outline.length);
  console.log("--- outline chapter lines ---");
  for (const line of outline.split(/\n/)) {
    if (/chapter\s*\d+/i.test(line) || /^\s*\d+[\.:)]/.test(line)) {
      console.log(line.slice(0, 120));
    }
  }
  console.log("\n--- manuscript chapter headings ---");
  for (const line of (d.content || "").split(/\n/)) {
    if (/^#{1,3}\s*.*chapter\s*\d+/i.test(line)) console.log(line.slice(0, 140));
  }
  process.exit(0);
}
main();
