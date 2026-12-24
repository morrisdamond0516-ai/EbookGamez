import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { eq, sql } from "drizzle-orm";
import { KDP_PACK_BOOKS } from "../shared/kdpBookPack.ts";

async function main() {
  for (const b of KDP_PACK_BOOKS) {
    const [book] = await db.select().from(books).where(eq(books.id, b.catalogId)).limit(1);
    let draftId = book?.sourceDraftId ?? null;
    let len = 0;
    let draftTitle = "";
    if (draftId) {
      const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, draftId)).limit(1);
      len = (d?.content || "").length;
      draftTitle = d?.title || "";
    }
    if (!draftId || len < 500) {
      const rows = await db
        .select()
        .from(draftEbooks)
        .where(sql`${draftEbooks.title} ilike ${"%" + b.title.slice(0, 24) + "%"} AND length(${draftEbooks.content}) > 500`)
        .orderBy(sql`length(${draftEbooks.content}) desc`)
        .limit(1);
      if (rows[0]) {
        draftId = rows[0].id;
        len = (rows[0].content || "").length;
        draftTitle = rows[0].title;
      }
    }
    console.log(
      `#${b.catalogId} sourceDraft=${book?.sourceDraftId ?? "null"} resolved=${draftId ?? "NONE"} len=${len} liveBookTitle=${(book?.title || "").slice(0, 36)} draftTitle=${draftTitle.slice(0, 36)}`,
    );
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
