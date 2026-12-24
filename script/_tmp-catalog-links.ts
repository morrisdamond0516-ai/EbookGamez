import "./load-env.ts";
import { db } from "../server/storage";
import { books, draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";

const shells = [675, 670, 671, 672, 669, 674];
for (const id of shells) {
  const [d] = await db.select({ id: draftEbooks.id, title: draftEbooks.title }).from(draftEbooks).where(eq(draftEbooks.id, id));
  const bySource = await db.select({ id: books.id, title: books.title, visible: books.visible, sourceDraftId: books.sourceDraftId }).from(books).where(eq(books.sourceDraftId, id));
  const byTitle = d?.title
    ? await db.select({ id: books.id, title: books.title, visible: books.visible, sourceDraftId: books.sourceDraftId }).from(books).where(eq(books.title, d.title))
    : [];
  console.log(`Draft #${id} ${d?.title?.slice(0, 55)}`);
  console.log(`  by source_draft_id:`, bySource.map((b) => `#${b.id} vis=${b.visible} "${b.title.slice(0, 45)}"`));
  console.log(`  by exact title:`, byTitle.map((b) => `#${b.id} src=${b.sourceDraftId} vis=${b.visible} "${b.title.slice(0, 45)}"`));
}
