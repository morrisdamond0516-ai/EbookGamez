/**
 * Cover Review follow-through after a title or cover is already changed.
 *
 * Title-adjustment reminders store the old title and reason. Change Cover Title
 * used to live only in the browser. This module keeps both lists in step with
 * the current draft title and the latest cover save, including covers pulled
 * from live by the Replit development cover sync.
 */
import { and, eq, sql } from "drizzle-orm";
import { books } from "@shared/schema";
import { db } from "./storage";

export type TitleReminderLike = {
  draftId: number;
  title: string;
  status?: string;
  genre?: string;
};

export type CurrentDraftTitle = {
  id: number;
  title: string | null;
  status?: string | null;
  genre?: string | null;
};

export type CoverTitleChangeRow = {
  draftId: number;
  field: string;
  id: number;
};

export function titlesMatch(left: string | null | undefined, right: string | null | undefined): boolean {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

export function reconcileRemindersWithCurrentTitles<T extends TitleReminderLike>(
  items: T[],
  drafts: CurrentDraftTitle[],
): { items: T[]; removedDraftIds: number[] } {
  const draftById = new Map(drafts.map((draft) => [draft.id, draft]));
  const kept: T[] = [];
  const removedDraftIds: number[] = [];

  for (const item of items) {
    const draft = draftById.get(item.draftId);
    if (!draft || !titlesMatch(item.title, draft.title)) {
      removedDraftIds.push(item.draftId);
      continue;
    }
    kept.push({
      ...item,
      title: String(draft.title || item.title),
      status: draft.status || item.status,
      genre: draft.genre || item.genre,
    });
  }

  return { items: kept, removedDraftIds };
}

export function coverTitleStateFromChangeLog(rows: CoverTitleChangeRow[]): {
  pendingIds: number[];
  doneIds: number[];
} {
  const latestTitle = new Map<number, number>();
  const latestCover = new Map<number, number>();

  for (const row of rows) {
    const draftId = Number(row.draftId);
    const id = Number(row.id);
    if (!Number.isInteger(draftId) || draftId <= 0 || !Number.isInteger(id) || id <= 0) continue;
    if (row.field === "title") {
      latestTitle.set(draftId, Math.max(latestTitle.get(draftId) || 0, id));
    } else if (row.field === "cover_url") {
      latestCover.set(draftId, Math.max(latestCover.get(draftId) || 0, id));
    }
  }

  const pendingIds: number[] = [];
  const doneIds: number[] = [];
  for (const [draftId, titleId] of latestTitle) {
    const coverId = latestCover.get(draftId) || 0;
    if (coverId > titleId) doneIds.push(draftId);
    else pendingIds.push(draftId);
  }

  pendingIds.sort((a, b) => a - b);
  doneIds.sort((a, b) => a - b);
  return { pendingIds, doneIds };
}

export type CatalogRenameCandidate = {
  id: number;
  title: string | null;
  sourceDraftId: number | null;
};

/**
 * Pick the one storefront book a rename may update.
 * Prefer the catalog row already linked to this draft. If none is linked, use a
 * single unlinked row with the old title. Never choose a different linked book
 * that merely shares the old title.
 */
export function chooseCatalogBookForRename(
  rows: CatalogRenameCandidate[],
  draftId: number,
  oldTitle: string,
  newTitle: string,
): { id: number } | { skip: string } {
  const linked = rows.filter((row) => row.sourceDraftId === draftId);
  if (linked.length > 1) {
    return { skip: "More than one catalog book is linked to this draft." };
  }
  if (linked.length === 1) {
    const book = linked[0];
    if (titlesMatch(book.title, oldTitle) || titlesMatch(book.title, newTitle)) {
      return { id: book.id };
    }
    return { skip: "The linked catalog book does not have this draft's old or new title." };
  }

  const unlinkedSameTitle = rows.filter(
    (row) => row.sourceDraftId == null && titlesMatch(row.title, oldTitle),
  );
  if (unlinkedSameTitle.length === 1) return { id: unlinkedSameTitle[0].id };
  if (unlinkedSameTitle.length > 1) {
    return { skip: "More than one unlinked catalog book still has the old title." };
  }
  return { skip: "No linked catalog book was found for this rename." };
}

export async function syncLinkedCatalogTitle(
  draftId: number,
  oldTitle: string,
  newTitle: string,
): Promise<{ updatedId: number | null; skipped?: string }> {
  const linked = await db
    .select({
      id: books.id,
      title: books.title,
      sourceDraftId: books.sourceDraftId,
    })
    .from(books)
    .where(eq(books.sourceDraftId, draftId));
  const sameTitle = await db
    .select({
      id: books.id,
      title: books.title,
      sourceDraftId: books.sourceDraftId,
    })
    .from(books)
    .where(sql`LOWER(TRIM(${books.title})) = LOWER(TRIM(${oldTitle}))`);
  const byId = new Map<number, CatalogRenameCandidate>();
  for (const row of [...linked, ...sameTitle]) byId.set(row.id, row);
  const choice = chooseCatalogBookForRename([...byId.values()], draftId, oldTitle, newTitle);
  if ("skip" in choice) {
    console.warn(`[CoverReviewFollowThrough] Skipped catalog rename for draft #${draftId}: ${choice.skip}`);
    return { updatedId: null, skipped: choice.skip };
  }

  await db
    .update(books)
    .set({
      title: newTitle,
      sourceDraftId: draftId,
    })
    .where(
      and(
        eq(books.id, choice.id),
        sql`(
          ${books.sourceDraftId} = ${draftId}
          OR (
            ${books.sourceDraftId} IS NULL
            AND LOWER(TRIM(${books.title})) = LOWER(TRIM(${oldTitle}))
          )
        )`,
      ),
    );
  return { updatedId: choice.id };
}

export async function loadCoverTitleFollowThrough(): Promise<{
  pendingIds: number[];
  doneIds: number[];
}> {
  try {
    const result: any = await db.execute(
      sql`SELECT id, draft_id, field FROM book_change_log WHERE field IN ('title', 'cover_url')`,
    );
    const rows = (result.rows ?? result ?? []).map((row: any) => ({
      id: Number(row.id),
      draftId: Number(row.draft_id ?? row.draftId),
      field: String(row.field || ""),
    }));
    return coverTitleStateFromChangeLog(rows);
  } catch (error: any) {
    console.warn("[CoverReviewFollowThrough] Could not read cover-title history:", error?.message || error);
    return { pendingIds: [], doneIds: [] };
  }
}
