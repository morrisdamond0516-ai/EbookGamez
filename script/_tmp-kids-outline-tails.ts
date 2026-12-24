import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq } from "drizzle-orm";

for (const id of [723, 724, 725, 696]) {
  const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, id));
  if (!d) continue;
  const o = d.outline || "";
  console.log("\n==== #" + id + " " + d.title + " ====");
  console.log("outline chars:", o.length);
  // print last 35% of outline
  console.log(o.slice(Math.floor(o.length * 0.55)));
}
