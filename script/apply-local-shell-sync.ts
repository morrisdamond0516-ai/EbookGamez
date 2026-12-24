/**
 * Apply known production shell-catalog links to local Cursor DB (no network).
 * Source: production audit-shell-title-content.ts run on Replit 2026-08-31.
 *
 *   npx tsx --import ./script/load-env.ts script/apply-local-shell-sync.ts
 *   npx tsx --import ./script/load-env.ts script/apply-local-shell-sync.ts --apply
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { books, draftEbooks } from "../shared/schema";
import { eq, inArray } from "drizzle-orm";
import { extractFirstH1, isAcceptableTitleH1Variance } from "../server/titleMismatchUtils.ts";

const apply = process.argv.includes("--apply");

/**
 * Local Cursor catalog → LOCAL draft ids after live manuscript pull (2026-12-08).
 * Do NOT point these at live draft ids (700–708) — those IDs mean different books locally.
 */
const PROD_CATALOG_LINKS: Array<{ bookId: number; sourceDraftId: number; title: string }> = [
  { bookId: 665, sourceDraftId: 675, title: "The Complete Home Electrical Wiring Guide" },
  { bookId: 600, sourceDraftId: 670, title: "Boundaries Without Guilt" },
  { bookId: 605, sourceDraftId: 671, title: "The Home Barista Handbook" },
  { bookId: 611, sourceDraftId: 672, title: "Fermentation at Home" },
  { bookId: 596, sourceDraftId: 669, title: "The Communication Cure" },
  { bookId: 653, sourceDraftId: 674, title: "The Vintage Home Revival" },
];

/** Previously mistaken “stale shells” — now hold the pulled manuscripts. Do not clear. */
const STALE_SHELL_DRAFT_IDS: number[] = [];

console.log("\n=== Apply production shell links to local Cursor DB ===");
console.log({ apply, db: process.env.DATABASE_URL?.replace(/:[^:@]+@/, ":***@") });

let catalogFixed = 0;
let staleCleaned = 0;

console.log("\n--- Catalog source_draft_id + visible ---");
for (const link of PROD_CATALOG_LINKS) {
  const [row] = await db
    .select({
      id: books.id,
      title: books.title,
      sourceDraftId: books.sourceDraftId,
      visible: books.visible,
    })
    .from(books)
    .where(eq(books.id, link.bookId))
    .limit(1);

  if (!row) {
    console.log(`  book #${link.bookId}: missing locally`);
    continue;
  }

  const needs = row.sourceDraftId !== link.sourceDraftId || row.visible !== true;
  console.log(
    `  #${link.bookId} source ${row.sourceDraftId ?? "null"} visible=${row.visible} → source #${link.sourceDraftId} visible=true${needs ? " [FIX]" : ""}`,
  );

  if (apply && needs) {
    await db
      .update(books)
      .set({ sourceDraftId: link.sourceDraftId, visible: true })
      .where(eq(books.id, link.bookId));
    catalogFixed++;
  }
}

console.log("\n--- Stale shell drafts (orphan wrong-body rows) ---");
for (const id of STALE_SHELL_DRAFT_IDS) {
  const [d] = await db
    .select({ id: draftEbooks.id, title: draftEbooks.title, content: draftEbooks.content, status: draftEbooks.status })
    .from(draftEbooks)
    .where(eq(draftEbooks.id, id))
    .limit(1);

  if (!d) {
    console.log(`  #${id}: not in local DB`);
    continue;
  }

  const len = (d.content || "").length;
  const h1 = len > 100 ? extractFirstH1(d.content!.slice(0, 800)) : null;
  const bad = h1 && d.title && !isAcceptableTitleH1Variance(d.title, h1);

  if (len > 100 && bad) {
    console.log(`  #${id} wrong H1 "${h1?.slice(0, 40)}" → clear content, demote`);
    if (apply) {
      await db
        .update(draftEbooks)
        .set({ content: null, status: "draft", publishedAt: null, pdfUrl: null })
        .where(eq(draftEbooks.id, id));
      staleCleaned++;
    }
  } else {
    console.log(`  #${id} content=${len} — ${len === 0 ? "already clean" : "ok or empty"}`);
  }
}

console.log("\n--- Title mismatch check (shell-related drafts with content) ---");
const checkDraftIds = [...STALE_SHELL_DRAFT_IDS, ...PROD_CATALOG_LINKS.map((l) => l.sourceDraftId)];
const drafts = await db
  .select({ id: draftEbooks.id, title: draftEbooks.title, content: draftEbooks.content })
  .from(draftEbooks)
  .where(inArray(draftEbooks.id, checkDraftIds));

let mismatches = 0;
for (const d of drafts) {
  if (!d.content || d.content.length < 100) continue;
  const h1 = extractFirstH1(d.content.slice(0, 800));
  if (h1 && d.title && !isAcceptableTitleH1Variance(d.title, h1)) {
    mismatches++;
    console.log(`  MISMATCH #${d.id}: ${d.title.slice(0, 35)} / ${h1.slice(0, 35)}`);
  }
}
if (mismatches === 0) console.log("  None among checked drafts.");

console.log("\n=== SUMMARY ===", { apply, catalogFixed, staleCleaned, mismatches });
if (!apply) console.log("\nDry run. Re-run with --apply to update local DB.\n");

process.exit(0);
