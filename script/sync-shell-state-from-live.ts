/**
 * Pull live catalog + draft metadata from production and fix local Cursor DB
 * for the six shell-title books (orphan shell drafts + catalog source_draft_id links).
 *
 * Does NOT download full manuscript text (use Push/Pull sync for that).
 *
 * Usage:
 *   npx tsx --import ./script/load-env.ts script/sync-shell-state-from-live.ts
 *   npx tsx --import ./script/load-env.ts script/sync-shell-state-from-live.ts --apply
 *
 * Requires in .env:
 *   DATABASE_URL          — local Cursor Postgres
 *   REPLIT_URL            — e.g. https://ebookgamez.replit.app
 *   ADMIN_PASSWORD        — same as production admin
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { books, draftEbooks } from "../shared/schema";
import { eq, inArray } from "drizzle-orm";
import { extractFirstH1, isAcceptableTitleH1Variance } from "../server/titleMismatchUtils.ts";

const apply = process.argv.includes("--apply");
const LIVE_BASE = (process.env.REPLIT_URL || "https://ebookgamez.replit.app").replace(/\/$/, "");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

/** Shell lifestyle/DIY titles that exist in local catalog. */
const SHELL_CATALOG_BOOK_IDS = [665, 600, 605, 611, 596, 653] as const;
/**
 * After 2026-12-08 live pull, local drafts 669/670/671/672/674/675 hold the real
 * manuscripts. Do NOT clear them. Live draft ids differ and must not be copied blindly.
 */
const STALE_SHELL_DRAFT_IDS: number[] = [];

type LiveExport = {
  exportedAt: string;
  sourceUrl?: string;
  books: Array<Record<string, unknown>>;
  drafts: Array<Record<string, unknown>>;
};

function pick<T>(row: Record<string, unknown>, camel: string, snake: string): T | undefined {
  return (row[camel] ?? row[snake]) as T | undefined;
}

async function fetchLiveExport(): Promise<LiveExport> {
  if (!ADMIN_PASSWORD) throw new Error("ADMIN_PASSWORD missing in .env");

  const login = await fetch(`${LIVE_BASE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN_PASSWORD }),
  });
  if (!login.ok) throw new Error(`Admin login failed: ${login.status} ${await login.text()}`);
  const { token } = (await login.json()) as { token: string };

  const res = await fetch(`${LIVE_BASE}/api/admin/download-books-json`, {
    headers: { "x-admin-token": token },
  });
  if (!res.ok) throw new Error(`Download JSON failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<LiveExport>;
}

async function main() {
  console.log("\n=== Sync shell catalog state from live → local Cursor DB ===");
  console.log({ apply, live: LIVE_BASE, localDb: process.env.DATABASE_URL?.replace(/:[^:@]+@/, ":***@") });

  const live = await fetchLiveExport();
  console.log(`Live export: ${live.books.length} books, ${live.drafts.length} drafts (${live.exportedAt})`);

  const liveBooksById = new Map(live.books.map((b) => [Number(b.id), b]));
  const liveDraftsById = new Map(live.drafts.map((d) => [Number(d.id), d]));

  let catalogUpdates = 0;
  let staleCleaned = 0;
  let draftsUpserted = 0;

  console.log("\n--- Catalog books (live source_draft_id → local) ---");
  for (const bookId of SHELL_CATALOG_BOOK_IDS) {
    const lb = liveBooksById.get(bookId);
    if (!lb) {
      console.log(`  book #${bookId}: NOT on live — skip`);
      continue;
    }
    const liveTitle = String(pick<string>(lb, "title", "title") || "");
    const liveSource = pick<number | null>(lb, "sourceDraftId", "source_draft_id") ?? null;
    const liveVisible = pick<boolean>(lb, "visible", "visible") ?? true;

    const [local] = await db
      .select({
        id: books.id,
        title: books.title,
        sourceDraftId: books.sourceDraftId,
        visible: books.visible,
      })
      .from(books)
      .where(eq(books.id, bookId))
      .limit(1);

    if (!local) {
      console.log(`  book #${bookId} "${liveTitle.slice(0, 45)}" — missing locally`);
      continue;
    }

    const needsUpdate = local.sourceDraftId !== liveSource || local.visible !== liveVisible;
    console.log(
      `  book #${bookId}: local source=${local.sourceDraftId} visible=${local.visible} → live source=${liveSource} visible=${liveVisible}${needsUpdate ? " [UPDATE]" : ""}`,
    );

    if (apply && needsUpdate) {
      await db
        .update(books)
        .set({ sourceDraftId: liveSource, visible: liveVisible })
        .where(eq(books.id, bookId));
      catalogUpdates++;
    }

    // Ensure canonical draft metadata exists locally (no content — metadata only)
    if (liveSource != null) {
      const ld = liveDraftsById.get(liveSource);
      if (ld) {
        const [existing] = await db
          .select({ id: draftEbooks.id, title: draftEbooks.title })
          .from(draftEbooks)
          .where(eq(draftEbooks.id, liveSource))
          .limit(1);
        if (!existing) {
          const title = String(pick<string>(ld, "title", "title") || liveTitle);
          console.log(`    draft #${liveSource} missing locally — would insert metadata stub "${title.slice(0, 40)}"`);
          if (apply) {
            await db.insert(draftEbooks).values({
              id: liveSource,
              title,
              topic: pick<string>(ld, "topic", "topic") || title,
              genre: pick<string>(ld, "genre", "genre") || "General",
              description: pick<string>(ld, "description", "description") || null,
              status: (pick<string>(ld, "status", "status") || "published") as "published",
              coverUrl: pick<string>(ld, "coverUrl", "cover_url") || null,
              backgroundUrl: pick<string>(ld, "backgroundUrl", "background_url") || null,
              coverStyleId: pick<string>(ld, "coverStyleId", "cover_style_id") || null,
              publishedAt: pick<Date>(ld, "publishedAt", "published_at")
                ? new Date(String(pick(ld, "publishedAt", "published_at")))
                : null,
              content: null,
              outline: null,
            });
            draftsUpserted++;
          }
        }
      }
    }
  }

  console.log("\n--- Stale shell drafts (clear wrong content locally) ---");
  for (const draftId of STALE_SHELL_DRAFT_IDS) {
    const [local] = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        status: draftEbooks.status,
        content: draftEbooks.content,
      })
      .from(draftEbooks)
      .where(eq(draftEbooks.id, draftId))
      .limit(1);

    if (!local) {
      console.log(`  #${draftId}: not in local DB — ok`);
      continue;
    }

    const h1 = local.content ? extractFirstH1(local.content.slice(0, 800)) : null;
    const mismatch = h1 && local.title && !isAcceptableTitleH1Variance(local.title, h1);
    const hasContent = (local.content || "").length > 100;

    console.log(
      `  #${draftId} "${(local.title || "").slice(0, 40)}" status=${local.status} content=${(local.content || "").length} mismatch=${!!mismatch}`,
    );

    if (hasContent && mismatch) {
      console.log(`    → clear wrong-body content, demote to draft`);
      if (apply) {
        await db
          .update(draftEbooks)
          .set({
            content: null,
            status: "draft",
            publishedAt: null,
            pdfUrl: null,
          })
          .where(eq(draftEbooks.id, draftId));
        staleCleaned++;
      }
    } else if (!hasContent) {
      console.log(`    → already empty`);
    } else {
      console.log(`    → content matches title, leave as-is`);
    }
  }

  // Verify title-mismatch candidates among shell-related ids
  console.log("\n--- Post-check (local) ---");
  const checkIds = [...STALE_SHELL_DRAFT_IDS, ...SHELL_CATALOG_BOOK_IDS.map((id) => {
    const lb = liveBooksById.get(id);
    return lb ? (pick<number | null>(lb, "sourceDraftId", "source_draft_id") ?? null) : null;
  }).filter((x): x is number => x != null)];

  const uniqueCheck = [...new Set(checkIds)];
  const rows = await db
    .select({ id: draftEbooks.id, title: draftEbooks.title, content: draftEbooks.content })
    .from(draftEbooks)
    .where(inArray(draftEbooks.id, uniqueCheck));

  let mismatches = 0;
  for (const r of rows) {
    if (!r.content || r.content.length < 100) continue;
    const h1 = extractFirstH1(r.content.slice(0, 800));
    if (h1 && r.title && !isAcceptableTitleH1Variance(r.title, h1)) {
      mismatches++;
      console.log(`  STILL MISMATCH draft #${r.id}: "${r.title.slice(0, 35)}" vs H1 "${h1.slice(0, 35)}"`);
    }
  }
  if (mismatches === 0) console.log("  No title/H1 mismatches among synced shell-related drafts with content.");

  console.log("\n=== SUMMARY ===");
  console.log({
    apply,
    catalogUpdates,
    staleCleaned,
    draftsUpserted,
    remainingMismatches: mismatches,
  });

  if (!apply) {
    console.log("\nDry run only. Re-run with --apply to update local Cursor DB.\n");
  }

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
