import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq } from "drizzle-orm";

const ids = [723, 724, 725, 696];
for (const id of ids) {
  const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, id));
  if (!d) continue;
  const c = d.content || "";
  const chs = c.split(/(?=^#{1,3}\s+)/m).filter(Boolean);
  console.log("\n==== #" + id + " " + d.title + " ====");
  console.log("chapters:", chs.length);
  console.log("LAST TITLE:", (chs[chs.length - 1] || "").split("\n")[0]);
  console.log("SECOND LAST:", (chs[chs.length - 2] || "").split("\n")[0]);
  console.log("--- LAST 1100 chars ---");
  console.log(c.trim().slice(-1100));
}
