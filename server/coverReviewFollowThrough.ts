/**
 * Cover Review follow-through after a title or cover is already changed.
 *
 * Title-adjustment reminders store the old title and reason. Change Cover Title
 * used to live only in the browser. This module keeps both lists in step with
 * the current draft title and the latest cover save, including covers pulled
 * from live by the Replit development cover sync.
 */
import { sql } from "drizzle-orm";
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
