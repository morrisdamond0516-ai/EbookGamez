import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { eq, sql } from "drizzle-orm";
import { KDP_UPLOAD_NOW } from "../shared/kdpQueues.ts";

function fmt(d: Date | string | null | undefined): string {
  if (!d) return "";
  const dt = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10);
}

async function main() {
  const lines: string[] = [
    "KDP PREVIOUS PUBLICATION DATES",
    "==============================",
    "Use: My book was previously published",
    "Enter the Original publication date below (YYYY-MM-DD).",
    "",
    "index | draftId | catalogId | originalPubDate | title",
    "------+---------+-----------+-----------------+------",
  ];

  let i = 0;
  for (const item of KDP_UPLOAD_NOW) {
    i++;
    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    let bookRow: { id: number; title: string; createdAt?: Date | null; updatedAt?: Date | null } | null = null;
    if (item.catalogId != null) {
      const [b] = await db.select().from(books).where(eq(books.id, item.catalogId)).limit(1);
      bookRow = b || null;
    }
    if (!bookRow && draft?.title) {
      const [b] = await db
        .select()
        .from(books)
        .where(sql`${books.title} ilike ${draft.title.slice(0, 40) + "%"}`)
        .limit(1);
      bookRow = b || null;
    }

    // Prefer earliest meaningful date: draft created/updated when published, or book created
    const draftAny = draft as any;
    const bookAny = bookRow as any;
    const candidates = [
      draftAny?.publishedAt,
      draftAny?.createdAt,
      draftAny?.updatedAt,
      bookAny?.createdAt,
      bookAny?.updatedAt,
    ]
      .map(fmt)
      .filter(Boolean)
      .sort();

    const original = candidates[0] || "UNKNOWN — use best estimate";
    const title = draft?.title || item.title;
    lines.push(
      `${String(i).padStart(2, "0")} | ${item.draftId} | ${item.catalogId ?? "-"} | ${original} | ${title}`,
    );
  }

  const out = path.join(process.cwd(), "tmp", "kdp-upload-now", "PUBLICATION-DATES.txt");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, lines.join("\n") + "\n", "utf8");
  console.log(lines.join("\n"));
  console.log("\nWrote", out);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
