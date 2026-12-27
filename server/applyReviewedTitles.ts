/**
 * Apply admin-reviewed titles to 1–20 selected drafts.
 * Search/preview happens first; this writes only after the admin clicks Apply.
 */
import { eq, sql } from "drizzle-orm";
import { draftEbooks, books } from "@shared/schema";
import { patchDraft, type PatchDraftDeps } from "./patchDraftHandler";
import { isRetiredDuplicateStatus, retiredDuplicateRenameMessage } from "@shared/retiredDuplicateDraft";

export const TITLE_WORKSHOP_MAX = 20;

export type ReviewedTitleItem = {
  id: number;
  title: string;
};

export type ApplyReviewedTitleResult = {
  draftId: number;
  ok: boolean;
  skipped?: boolean;
  oldTitle?: string;
  newTitle?: string;
  error?: string;
};

export type ApplyReviewedTitlesOutcome =
  | { ok: false; error: string; status: number }
  | {
      ok: true;
      succeeded: number;
      failed: number;
      skipped: number;
      results: ApplyReviewedTitleResult[];
    };

export function parseReviewedTitleItems(raw: unknown):
  | { ok: true; items: ReviewedTitleItem[] }
  | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Send the selected books and their new titles." };
  }
  const items: ReviewedTitleItem[] = [];
  const seen = new Set<number>();
  for (const row of raw) {
    const id = Number((row as { id?: unknown })?.id);
    const title = typeof (row as { title?: unknown })?.title === "string"
      ? String((row as { title: string }).title).trim()
      : "";
    if (!Number.isInteger(id) || id <= 0) {
      return { ok: false, error: "Each selected book needs a valid ID." };
    }
    if (!title) {
      return { ok: false, error: `Book #${id} needs a title before it can be applied.` };
    }
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({ id, title });
  }
  if (items.length === 0) {
    return { ok: false, error: "Select 1 to 20 books first." };
  }
  if (items.length > TITLE_WORKSHOP_MAX) {
    return { ok: false, error: `Please apply titles to ${TITLE_WORKSHOP_MAX} books or fewer at a time.` };
  }
  return { ok: true, items };
}

export type ApplyReviewedTitlesDeps = PatchDraftDeps & {
  db: PatchDraftDeps["db"] & {
    update: (table: any) => any;
  };
  blockIfTitleNotOriginal: (title: string, genre?: string | null) => Promise<string | null>;
  findCatalogBookForDraft?: (
    draftId: number,
    draftTitle: string,
  ) => Promise<{ id: number } | null>;
  getCatalogDescriptionFromDraft?: (description: string | null | undefined, fallback: string) => string;
  clearTitleRemindersForDrafts?: (draftIds: number[]) => Promise<void>;
};

export async function applyReviewedTitles(
  rawItems: unknown,
  deps: ApplyReviewedTitlesDeps,
): Promise<ApplyReviewedTitlesOutcome> {
  const parsed = parseReviewedTitleItems(rawItems);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, status: 400 };
  }

  const results: ApplyReviewedTitleResult[] = [];
  const succeededIds: number[] = [];

  for (const item of parsed.items) {
    const [existing] = await deps.db.select().from(draftEbooks).where(eq(draftEbooks.id, item.id));
    if (!existing) {
      results.push({ draftId: item.id, ok: false, error: "Draft not found" });
      continue;
    }
    if (isRetiredDuplicateStatus(existing.status)) {
      results.push({
        draftId: item.id,
        ok: false,
        error: retiredDuplicateRenameMessage(existing.description),
      });
      continue;
    }

    const oldTitle = String(existing.title || "").trim();
    if (oldTitle.toLowerCase() === item.title.toLowerCase()) {
      results.push({
        draftId: item.id,
        ok: true,
        skipped: true,
        oldTitle,
        newTitle: oldTitle,
      });
      continue;
    }

    try {
      const blocked = await deps.blockIfTitleNotOriginal(item.title, existing.genre);
      if (blocked) {
        results.push({
          draftId: item.id,
          ok: false,
          oldTitle,
          newTitle: item.title,
          error: blocked,
        });
        continue;
      }

      const patched = await patchDraft(String(item.id), { title: item.title }, { db: deps.db });
      if (!patched.ok) {
        results.push({
          draftId: item.id,
          ok: false,
          oldTitle,
          newTitle: item.title,
          error: "Could not save the new title.",
        });
        continue;
      }

      if (existing.status === "published") {
        const catalog =
          (await deps.findCatalogBookForDraft?.(item.id, oldTitle)) ||
          (await deps.findCatalogBookForDraft?.(item.id, item.title));
        const catalogDesc = deps.getCatalogDescriptionFromDraft?.(
          patched.draft.description,
          item.title,
        );
        if (catalog) {
          await deps.db
            .update(books)
            .set({
              title: item.title,
              description: catalogDesc || undefined,
              sourceDraftId: item.id,
            })
            .where(eq(books.id, catalog.id));
        }
        await deps.db
          .update(books)
          .set({
            title: item.title,
            description: catalogDesc,
          })
          .where(sql`LOWER(TRIM(${books.title})) = LOWER(TRIM(${oldTitle}))`);
      }

      succeededIds.push(item.id);
      results.push({
        draftId: item.id,
        ok: true,
        oldTitle,
        newTitle: item.title,
      });
    } catch (error: any) {
      results.push({
        draftId: item.id,
        ok: false,
        oldTitle,
        newTitle: item.title,
        error: error?.message || "Failed to apply title",
      });
    }
  }

  if (succeededIds.length > 0) {
    await deps.clearTitleRemindersForDrafts?.(succeededIds);
  }

  const skipped = results.filter((r) => r.skipped).length;
  const succeeded = results.filter((r) => r.ok && !r.skipped).length;
  return {
    ok: true,
    succeeded,
    failed: results.filter((r) => !r.ok).length,
    skipped,
    results,
  };
}
