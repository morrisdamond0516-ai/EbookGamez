/**
 * Run pipeline auto-repair → ready for drafts stuck after dialogue/illustrations.
 *   npx tsx --import ./script/load-env.ts script/auto-repair-promote.ts 742 743 744 745 746 747
 */
import "./load-env.ts";
import { autoRepairAndPromoteAfterPipeline } from "../server/contentStudio";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq } from "drizzle-orm";

const ids = process.argv
  .slice(2)
  .map((a) => parseInt(a, 10))
  .filter((n) => Number.isInteger(n) && n > 0);

if (ids.length === 0) {
  console.error("Usage: auto-repair-promote.ts <id> [id...]");
  process.exit(1);
}

for (const id of ids) {
  console.log(`\n======== #${id} ========`);
  try {
    const result = await autoRepairAndPromoteAfterPipeline(id);
    const [d] = await db.select({ id: draftEbooks.id, status: draftEbooks.status, title: draftEbooks.title })
      .from(draftEbooks)
      .where(eq(draftEbooks.id, id));
    console.log(
      `#${id} pass=${result.pass} promoted=${result.promoted} status=${d?.status}` +
        (result.repairs.length ? `\n  repairs: ${result.repairs.join("; ")}` : "") +
        (result.issues.length ? `\n  issues: ${result.issues.slice(0, 5).join("; ")}` : ""),
    );
  } catch (err: any) {
    console.error(`#${id} FATAL: ${err?.message || err}`);
  }
}
