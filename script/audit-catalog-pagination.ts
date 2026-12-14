/**
 * Full-catalog pagination audit using the locked 500x680 reader measurements
 * (LOCKED_READER_PAGINATION_SPEC in shared/readerPageSplit.ts).
 *
 * Streams books in small ID batches so it can verify every book in the database
 * quickly without loading all manuscripts into memory at once.
 *
 * Usage: npx tsx script/audit-catalog-pagination.ts
 */
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { inArray, isNotNull, sql } from "drizzle-orm";
import {
  normalizeActivityBookContent,
  isActivityOrWorkbookGenre,
  isRuledWritingLine,
  parseLabeledWritingLine,
  shouldRenderAsWorksheetLine,
  isAsciiPuzzleLine,
  isWorksheetSectionHeader,
} from "../shared/activityBookContent";
import {
  usesSchoolbookPageLayout,
  isInstructionalSectionHeader,
} from "../shared/educationalBookQuality";
import {
  splitIntoPages,
  getReaderLayoutPreset,
  WORKBOOK_MAX_VISUAL_LINES,
  pageVisualLines,
} from "../shared/readerPageSplit";

function parseChapters(content: string) {
  const lines = content.split("\n");
  const chapters: { number: number; title: string; content: string }[] = [];
  let cur: { number: number; title: string; content: string } | null = null;
  let buf: string[] = [];
  for (const line of lines) {
    const m = line.match(/^#{1,2}\s*\*?\*?(Chapter\s+\d+[^*]*)\*?\*?$/i);
    if (m) {
      if (cur) {
        cur.content = buf.join("\n").trim();
        chapters.push(cur);
      }
      buf = [];
      cur = { number: chapters.length + 1, title: m[1].trim(), content: "" };
    } else if (cur) {
      buf.push(line);
    }
  }
  if (cur) {
    cur.content = buf.join("\n").trim();
    chapters.push(cur);
  }
  return chapters;
}

function realPx(line: string, smallIllus: boolean, schoolbook: boolean): number {
  const t = line.trim();
  if (!t) return 8;
  if (isAsciiPuzzleLine(t) || t.startsWith("\x01PUZZLE\x01")) {
    const raw = t.replace(/^\x01PUZZLE\x01/, "");
    return 24 + Math.max(1, Math.ceil(raw.length / 58)) * 10.5;
  }
  if (shouldRenderAsWorksheetLine(t)) {
    const isBullet = t.startsWith("- ") || t.startsWith("\u2022 ");
    const s = t.replace(/^[-•]\s+/, "");
    if (isRuledWritingLine(s)) return 39.5;
    const lab = parseLabeledWritingLine(s);
    if (lab) return 41.5 + (Math.max(1, Math.ceil(lab.label.length / 26)) - 1) * 16;
    const avail = isBullet ? 440 : 460;
    const plain = s.replace(/_{3,}/g, "").replace(/\*+/g, "").trim();
    const textPx = plain.length * 6.6;
    const rules = (s.match(/_{3,}/g) || []).length || 1;
    if (textPx + rules * 86 <= avail) return 41.5;
    return 12 + Math.max(1, Math.ceil(textPx / avail)) * 19 + 6 + 29.5;
  }
  const im = t.match(/\[(?:ILLUSTRATION|IMAGE|COMIC PANEL):\s*(.+?)\]/i);
  if (im) {
    const payload = im[1].trim();
    const pipeIdx = payload.indexOf(" | ");
    const src = (pipeIdx >= 0 ? payload.slice(0, pipeIdx) : payload).trim();
    const cap = pipeIdx >= 0 ? payload.slice(pipeIdx + 3).trim() : "";
    const isUrl = src.startsWith("http") || src.startsWith("/");
    let px = isUrl ? (smallIllus ? 433 : 454) : 120;
    if (cap) px += 25;
    return px;
  }
  const h =
    t.match(/^#{2,}\s*\**\s*(.+?)\s*\**\s*$/) ||
    t.match(/^\*\*([^*]+)\*\*\s*:?\s*$/);
  if (h) {
    const plain = h[1].replace(/\*+/g, "").trim();
    if (schoolbook && (isInstructionalSectionHeader(t) || isInstructionalSectionHeader(plain))) {
      return 64;
    }
    if (isWorksheetSectionHeader(plain)) {
      return 32 + Math.max(1, Math.ceil(plain.length / 40)) * 22.5;
    }
    if (t.startsWith("#")) return 20 + Math.max(1, Math.ceil(plain.length / 42)) * 24;
  }
  if (t.startsWith("|")) return Math.max(1, Math.ceil(t.length / 60)) * 20.625 + 4;
  const isBullet = t.startsWith("- ") || t.startsWith("\u2022 ");
  const estPx = t.length * 6.6;
  const w = isBullet ? Math.ceil(estPx / 440) : Math.ceil((estPx + 20) / 460);
  return Math.max(1, w) * 20.625 + (isBullet ? 3 : 4);
}

async function main() {
  const idRows = await db
    .select({ id: draftEbooks.id })
    .from(draftEbooks)
    .where(sql`content IS NOT NULL AND length(content) > 500`);
  const allIds = idRows.map((r) => r.id).sort((a, b) => a - b);

  let booksChecked = 0;
  let coloringSkipped = 0;
  let noChaptersSkipped = 0;
  let totalPages = 0;
  let totalBleeds = 0;
  let artOrderIssues = 0;
  let fullPageArtIssues = 0;
  const bleedBooks: { id: number; title: string; genre: string; bleeds: number; maxPx: number; sample: string }[] = [];
  const genreStats: Record<string, { books: number; pages: number; bleeds: number; fillSum: number; fillCount: number }> = {};

  const BATCH_SIZE = 25;
  for (let offset = 0; offset < allIds.length; offset += BATCH_SIZE) {
    const batchIds = allIds.slice(offset, offset + BATCH_SIZE);
    const rows = await db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        genre: draftEbooks.genre,
        content: draftEbooks.content,
      })
      .from(draftEbooks)
      .where(inArray(draftEbooks.id, batchIds));

    for (const d of rows) {
      if (!d.content) continue;
      const isColoring =
        d.content.includes("**Coloring Book**") ||
        (d.genre || "").toLowerCase().includes("coloring");
      if (isColoring) {
        coloringSkipped++;
        continue;
      }

      const isWorkbook = isActivityOrWorkbookGenre(d.genre);
      const isSchoolbook = usesSchoolbookPageLayout(d.genre);
      const preset = getReaderLayoutPreset(d.genre || "", d.title);
      const smallIllus = isWorkbook || isSchoolbook || preset.smallIllustrations;
      const maxLines = isWorkbook ? WORKBOOK_MAX_VISUAL_LINES : preset.maxLines;
      const raw = isWorkbook ? normalizeActivityBookContent(d.content) : d.content;
      const chapters = parseChapters(raw);
      if (chapters.length === 0) {
        noChaptersSkipped++;
        continue;
      }

      booksChecked++;
      const gKey = d.genre || "Unknown";
      if (!genreStats[gKey]) {
        genreStats[gKey] = { books: 0, pages: 0, bleeds: 0, fillSum: 0, fillCount: 0 };
      }
      genreStats[gKey].books++;

      let bookBleeds = 0;
      let bookMaxPx = 0;
      let sample = "";

      for (const ch of chapters) {
        const origArt = [...ch.content.matchAll(/\[(?:ILLUSTRATION|IMAGE|COMIC PANEL):\s*([^\]]+)\]/gi)].map((m) =>
          m[1].trim(),
        );
        const pages = splitIntoPages(ch.content, 0, {
          smallIllustrations: smallIllus,
          maxLines,
          mergeUnderfilled: true,
        });
        const outArt: string[] = [];

        for (let i = 0; i < pages.length; i++) {
          const p = pages[i];
          totalPages++;
          genreStats[gKey].pages++;

          const artLines = p.filter((l) => /\[(?:ILLUSTRATION|IMAGE|COMIC PANEL):/i.test(l));
          for (const al of artLines) {
            const m = al.match(/\[(?:ILLUSTRATION|IMAGE|COMIC PANEL):\s*([^\]]+)\]/i);
            if (m) outArt.push(m[1].trim());
          }
          const nonBlank = p.filter((l) => l.trim() !== "");
          const isArtOnly = nonBlank.length > 0 && nonBlank.length === artLines.length;
          if (!smallIllus && artLines.length > 0) {
            const isUrlArt = artLines.some(
              (l) => l.includes("/uploads/") || l.includes("/objstore/") || l.includes("http"),
            );
            if (isUrlArt && !isArtOnly) fullPageArtIssues++;
          }

          if (!isArtOnly) {
            const actPx = p.reduce((s, l) => s + realPx(l, smallIllus, isSchoolbook), 0);
            if (actPx > bookMaxPx) bookMaxPx = actPx;
            if (actPx > 588) {
              bookBleeds++;
              totalBleeds++;
              genreStats[gKey].bleeds++;
              if (!sample) sample = nonBlank.slice(0, 2).map((l) => l.slice(0, 45)).join(" | ");
            }
            const isLast = i === pages.length - 1;
            const nextIsArt =
              !smallIllus &&
              i + 1 < pages.length &&
              pages[i + 1].some((l) => /\[ILLUSTRATION:/i.test(l));
            if (!isLast && !nextIsArt && artLines.length === 0) {
              genreStats[gKey].fillSum += pageVisualLines(p, smallIllus) / maxLines;
              genreStats[gKey].fillCount++;
            }
          }
        }

        if (origArt.length !== outArt.length || origArt.some((a, idx) => a !== outArt[idx])) {
          artOrderIssues++;
        }
      }

      if (bookBleeds > 0) {
        bleedBooks.push({
          id: d.id,
          title: d.title,
          genre: gKey,
          bleeds: bookBleeds,
          maxPx: Math.round(bookMaxPx),
          sample,
        });
      }
    }
  }

  const allFills = Object.values(genreStats);
  const overallFillPct = Math.round(
    (allFills.reduce((s, g) => s + g.fillSum, 0) /
      Math.max(1, allFills.reduce((s, g) => s + g.fillCount, 0))) *
      100,
  );

  console.log("=== FULL CATALOG PAGINATION AUDIT ===");
  console.log({
    booksChecked,
    coloringSkipped,
    noChaptersSkipped,
    totalPages,
    overallFillPct: `${overallFillPct}%`,
    totalBleeds,
    bleedBookCount: bleedBooks.length,
    artOrderIssues,
    fullPageArtIssues,
  });

  if (bleedBooks.length > 0) {
    bleedBooks.sort((a, b) => b.maxPx - a.maxPx);
    console.log("\nBooks with any page > 588px (up to 15):");
    for (const b of bleedBooks.slice(0, 15)) {
      console.log(`  #${b.id} [${b.genre}] ${b.title.slice(0, 40)} | bleeds=${b.bleeds} | maxPx=${b.maxPx} | ${b.sample}`);
    }
  }

  const lowFillGenres = Object.entries(genreStats)
    .filter(([, s]) => s.fillCount > 20 && s.fillSum / s.fillCount < 0.88)
    .map(([g, s]) => ({
      genre: g,
      books: s.books,
      avgFillPct: Math.round((s.fillSum / s.fillCount) * 100),
    }));
  console.log("\nGenres with avg fill < 88%:", lowFillGenres);

  process.exit(totalBleeds > 0 || artOrderIssues > 0 || fullPageArtIssues > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
