/**
 * Audit wiring after live→local placer pull (local DB + light live catalog).
 *
 *   node script/run-tsx.mjs script/_tmp-audit-pulled-wiring.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import pg from "pg";
import { extractFirstH1, isAcceptableTitleH1Variance } from "../server/titleMismatchUtils.ts";

const LIVE = (process.env.SYNC_BASE_URL || process.env.REPLIT_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);

function norm(t: string): string {
  return String(t || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}
function base(t: string): string {
  return norm(t).split(/[:–—|]/)[0].trim();
}

async function main() {
  const applied = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "tmp", "pull-live-placers-applied.json"), "utf8"),
  );
  const pairs = (applied.results || []).filter((r: any) => r.action === "pulled");
  const localIds: number[] = pairs.map((p: any) => p.localId);

  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();

  const drafts = await c.query(
    `SELECT id, title, status, genre, cover_url, background_url, published_at,
       CASE WHEN content IS NULL OR trim(content)='' THEN 0
         ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words,
       left(content, 1000) AS head
     FROM draft_ebooks WHERE id = ANY($1::int[])`,
    [localIds],
  );
  const draftById = new Map(drafts.rows.map((r: any) => [Number(r.id), r]));

  const catalog = await c.query(
    `SELECT id, title, visible, source_draft_id AS "sourceDraftId", genre
     FROM books ORDER BY id`,
  );

  // Preload any source drafts referenced by candidate catalog rows
  const candidateBookIds = new Set<number>();
  const sourceIds = new Set<number>();
  for (const p of pairs) {
    const title = p.title as string;
    for (const b of catalog.rows) {
      const bt = norm(b.title);
      if (bt === norm(title) || bt === base(title)) {
        candidateBookIds.add(Number(b.id));
        if (b.sourceDraftId != null) sourceIds.add(Number(b.sourceDraftId));
      }
    }
  }
  const allSourceIds = [...new Set([...sourceIds, ...localIds])];
  const srcDrafts = await c.query(
    `SELECT id, title,
       CASE WHEN content IS NULL OR trim(content)='' THEN 0
         ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words
     FROM draft_ebooks WHERE id = ANY($1::int[])`,
    [allSourceIds],
  );
  const srcById = new Map(srcDrafts.rows.map((r: any) => [Number(r.id), r]));

  // Light live catalog (no manuscript bodies)
  let liveBooks: any[] = [];
  try {
    const res = await fetch(`${LIVE}/api/books?limit=2000`);
    if (res.ok) {
      const j = await res.json();
      liveBooks = j.books || j || [];
    }
  } catch (e: any) {
    console.log("Live /api/books failed:", e?.message || e);
  }

  const hardProblems: any[] = [];
  const catalogFixes: any[] = [];
  const noCatalog: any[] = [];
  const statusCounts: Record<string, number> = {};
  const contentOk: any[] = [];

  for (const p of pairs) {
    const d = draftById.get(p.localId);
    if (!d) {
      hardProblems.push({ localId: p.localId, problem: "missing_draft", title: p.title });
      continue;
    }
    statusCounts[d.status] = (statusCounts[d.status] || 0) + 1;

    if (norm(d.title) !== norm(p.title)) {
      hardProblems.push({
        localId: p.localId,
        problem: "title_mismatch",
        expected: p.title,
        localTitle: d.title,
      });
      continue;
    }
    if (Number(d.words) < 5000) {
      hardProblems.push({ localId: p.localId, problem: "thin", words: d.words, title: p.title });
      continue;
    }
    const h1 = extractFirstH1(String(d.head || ""));
    if (h1 && !isAcceptableTitleH1Variance(d.title, h1)) {
      hardProblems.push({ localId: p.localId, problem: "h1_mismatch", title: d.title, h1 });
    } else {
      contentOk.push({
        localId: p.localId,
        liveId: p.liveId,
        status: d.status,
        words: Number(d.words),
        title: d.title,
        hasCover: !!(d.cover_url || d.background_url),
      });
    }

    const candidates = catalog.rows.filter((b: any) => {
      const bt = norm(b.title);
      return bt === norm(p.title) || bt === base(p.title);
    });

    if (!candidates.length) {
      noCatalog.push({
        localId: p.localId,
        status: d.status,
        words: Number(d.words),
        title: p.title,
        liveCatalog: liveBooks
          .filter((b) => norm(b.title || "") === norm(p.title) || norm(b.title || "") === base(p.title))
          .map((b) => ({
            id: b.id,
            title: b.title,
            sourceDraftId: b.sourceDraftId ?? b.source_draft_id ?? null,
            visible: b.visible,
          })),
      });
    }

    for (const b of candidates) {
      const src = b.sourceDraftId == null ? null : Number(b.sourceDraftId);
      if (src === p.localId) continue;
      const sd = src != null ? srcById.get(src) : null;
      const srcHasSameBook =
        sd && norm(sd.title) === norm(p.title) && Number(sd.words) >= 5000;
      // Also accept if source draft title base matches and has content AND equals candidate book intent
      if (srcHasSameBook) continue;
      catalogFixes.push({
        bookId: Number(b.id),
        bookTitle: b.title,
        visible: b.visible,
        from: src,
        fromTitle: sd?.title || null,
        fromWords: sd ? Number(sd.words) : 0,
        to: p.localId,
        toTitle: p.title,
      });
    }
  }

  const out = {
    summary: {
      pulled: pairs.length,
      contentOk: contentOk.length,
      hardProblems: hardProblems.length,
      catalogSourceFixesNeeded: catalogFixes.length,
      noLocalCatalogRow: noCatalog.length,
      statusCounts,
      liveCatalogRowsSeen: liveBooks.length,
    },
    hardProblems,
    catalogFixes,
    noCatalog,
    contentOkSample: contentOk.slice(0, 15),
  };
  const outPath = path.join(process.cwd(), "tmp", "pulled-wiring-audit.json");
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));

  console.log("\n=== WIRING AUDIT ===");
  console.log(out.summary);
  if (hardProblems.length) {
    console.log("\nHard problems:");
    for (const h of hardProblems) console.log(" ", h);
  }
  console.log(`\nCatalog sourceDraftId should point at local draft (${catalogFixes.length}):`);
  for (const f of catalogFixes) {
    console.log(
      `  book#${f.bookId} "${String(f.bookTitle).slice(0, 40)}" source ${f.from} (${String(f.fromTitle || "").slice(0, 30)} ${f.fromWords}w) → #${f.to}`,
    );
  }
  console.log(`\nPublished/ready with no local catalog row (${noCatalog.length}):`);
  for (const n of noCatalog.slice(0, 40)) {
    console.log(
      `  draft#${n.localId} [${n.status}] ${n.words}w | ${n.title.slice(0, 55)} | liveCatalog=${n.liveCatalog.length}`,
    );
  }
  console.log(`\nWrote ${outPath}`);
  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
