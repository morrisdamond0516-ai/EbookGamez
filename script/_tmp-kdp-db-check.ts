import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { eq, sql } from "drizzle-orm";
import { KDP_PACK_BOOKS } from "../shared/kdpBookPack.ts";

async function main() {
  let found = 0;
  for (const b of KDP_PACK_BOOKS) {
    const [book] = await db.select().from(books).where(eq(books.id, b.catalogId)).limit(1);
    const rows = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        status: draftEbooks.status,
        len: sql<number>`length(${draftEbooks.content})`,
      })
      .from(draftEbooks)
      .where(sql`${draftEbooks.title} = ${b.title}`)
      .limit(2);
    const ok = rows.some((r) => Number(r.len) > 500);
    if (ok) found++;
    console.log(
      `#${b.catalogId} book=${book ? "Y" : "N"} drafts=${rows.length} lens=${rows.map((r) => r.len).join(",") || "-"} ${b.title.slice(0, 42)}`,
    );
  }
  console.log(`\nManuscripts found by title: ${found}/${KDP_PACK_BOOKS.length}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
