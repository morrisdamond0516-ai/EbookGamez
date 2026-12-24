import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq, sql } from "drizzle-orm";

async function peek(id: number) {
  const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, id)).limit(1);
  if (!d) {
    console.log(id, "missing");
    return;
  }
  const c = d.content || "";
  const ill = (c.match(/\[ILLUSTRATION:/gi) || []).length;
  const words = c.trim().split(/\s+/).filter(Boolean).length;
  console.log(`\n#${id} ${d.title}`);
  console.log(`status=${d.status} genre=${d.genre} words=${words} ill=${ill} chars=${c.length}`);
  console.log("HEAD:", c.slice(0, 500).replace(/\s+/g, " "));
  console.log("END:", c.slice(-300).replace(/\s+/g, " "));
}

async function main() {
  // chosen ADHD workbook
  const adhd = await db
    .select({ id: draftEbooks.id, title: draftEbooks.title, len: sql<number>`length(coalesce(${draftEbooks.content},''))` })
    .from(draftEbooks)
    .where(sql`${draftEbooks.title} ilike ${"%ADHD-Friendly Productivity Workbook%"}`)
    .limit(3);
  console.log("ADHD workbook rows", adhd);

  await peek(369);
  await peek(729); // Kindergarten
  await peek(734); // Grade 1 Math
  await peek(385); // Kawaii

  process.exit(0);
}
main();
