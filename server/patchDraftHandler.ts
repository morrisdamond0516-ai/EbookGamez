/**
 * patchDraftHandler.ts
 *
 * Extracted core logic for PATCH /api/content-studio/drafts/:id so it can
 * be unit-tested independently of the full Express app setup.
 *
 * The handler:
 *  1. Validates the draft ID is a valid integer.
 *  2. Confirms the draft exists in the database.
 *  3. Validates any provided fields (title, suggestedPrice, genre).
 *  4. Applies the updates and returns the updated draft.
 */

import { eq } from "drizzle-orm";
import { draftEbooks } from "@shared/schema";
import { replaceFirstH1, replaceOutlineTitle } from "./titleMismatchUtils";
import { recordPreviousTitleInDescription } from "@shared/titleRepairMetadata";
import { isRetiredDuplicateStatus, retiredDuplicateRenameMessage } from "@shared/retiredDuplicateDraft";

export interface PatchDraftDeps {
  /** Drizzle DB instance (or compatible duck-type). */
  db: {
    select: (fields?: any) => any;
    update: (table: any) => any;
  };
}

export type PatchDraftError =
  | { kind: "invalid_id" }
  | { kind: "not_found" }
  | { kind: "invalid_title" }
  | { kind: "invalid_price" }
  | { kind: "invalid_genre" }
  | { kind: "no_fields" }
  | { kind: "retired_duplicate"; message: string };

export type PatchDraftOutcome =
  | { ok: true; draft: Record<string, any> }
  | { ok: false; error: PatchDraftError };

/**
 * Core handler: validates and applies a partial update to a draft ebook.
 *
 * @param rawId   - The raw `:id` route parameter (string).
 * @param body    - The request body (may contain title, suggestedPrice, genre).
 * @param deps    - Injected database dependency.
 */
export async function patchDraft(
  rawId: string,
  body: { title?: unknown; suggestedPrice?: unknown; genre?: unknown },
  deps: PatchDraftDeps,
): Promise<PatchDraftOutcome> {
  const draftId = parseInt(rawId, 10);
  if (isNaN(draftId)) {
    return { ok: false, error: { kind: "invalid_id" } };
  }

  // Check if draft exists
  const [existing] = await deps.db.select().from(draftEbooks).where(eq(draftEbooks.id, draftId));
  if (!existing) {
    return { ok: false, error: { kind: "not_found" } };
  }

  const { title, suggestedPrice, genre } = body;
  if (title !== undefined && isRetiredDuplicateStatus(existing.status)) {
    return {
      ok: false,
      error: { kind: "retired_duplicate", message: retiredDuplicateRenameMessage(existing.description) },
    };
  }

  // Validate inputs
  if (title !== undefined && (typeof title !== "string" || title.trim().length === 0)) {
    return { ok: false, error: { kind: "invalid_title" } };
  }
  if (suggestedPrice !== undefined) {
    const price = parseFloat(suggestedPrice as string);
    if (isNaN(price) || price < 0) {
      return { ok: false, error: { kind: "invalid_price" } };
    }
  }
  if (genre !== undefined && (typeof genre !== "string" || genre.trim().length === 0)) {
    return { ok: false, error: { kind: "invalid_genre" } };
  }

  const updates: Record<string, any> = {};
  if (title !== undefined) {
    updates.title = (title as string).trim();
    // Admin renamed the book: make the heading in the book text follow, so the
    // "title doesn't match content H1" warning never fires for an intentional rename.
    if (typeof existing.content === "string" && existing.content.length > 0) {
      const nextContent = replaceFirstH1(existing.content, updates.title);
      if (nextContent !== existing.content) updates.content = nextContent;
    }
    // Published books: remember the old title so Push to Production can find the live copy after the rename.
    if (
      existing.status === "published" &&
      typeof existing.title === "string" &&
      existing.title.trim().toLowerCase() !== updates.title.toLowerCase()
    ) {
      updates.description = recordPreviousTitleInDescription(existing.description, existing.title);
    }
    if (typeof existing.outline === "string" && existing.outline.length > 0) {
      const nextOutline = replaceOutlineTitle(existing.outline, updates.title);
      if (nextOutline && nextOutline !== existing.outline) updates.outline = nextOutline;
    }
  }
  if (suggestedPrice !== undefined) updates.suggestedPrice = suggestedPrice;
  if (genre !== undefined) updates.genre = (genre as string).trim();

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: { kind: "no_fields" } };
  }

  await deps.db.update(draftEbooks).set(updates).where(eq(draftEbooks.id, draftId));
  const [updated] = await deps.db.select().from(draftEbooks).where(eq(draftEbooks.id, draftId));
  return { ok: true, draft: updated };
}
