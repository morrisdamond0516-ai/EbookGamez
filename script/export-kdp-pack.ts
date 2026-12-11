/**
 * Export per-book KDP upload folders:
 *   manuscript (EPUB + PDF) SEPARATE from marketing cover (JPG/PNG)
 *   + kdp-listing.txt (description, categories, 7 keywords)
 *   + FIXES-NEEDED.txt (Amazon rejection risks)
 *
 * Usage:
 *   npx tsx --import ./script/load-env.ts script/export-kdp-pack.ts
 *   npx tsx --import ./script/load-env.ts script/export-kdp-pack.ts --ids=665,730,735
 *   npx tsx --import ./script/load-env.ts script/export-kdp-pack.ts --live-meta
 *
 * Output: tmp/kdp-pack/<nn-slug>/
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { books, draftEbooks } from "../shared/schema";
import { eq, sql } from "drizzle-orm";
import { generateDistributionEpub } from "../server/epubGenerator.ts";
import { createPdfFromContent } from "../server/contentStudio.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { kdpDimensionChecklistText } from "../shared/kdpCoverDimensions.ts";
import { KDP_PACK_BOOKS, type KdpListing } from "../shared/kdpBookPack.ts";
import { extractFirstH1, isAcceptableTitleH1Variance } from "../server/titleMismatchUtils.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-pack");
const idsArg = process.argv.find((a) => a.startsWith("--ids="));
const selectedIds = idsArg
  ? idsArg
      .slice("--ids=".length)
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n))
  : KDP_PACK_BOOKS.map((b) => b.catalogId);

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function words(s: string): number {
  return (s || "").trim().split(/\s+/).filter(Boolean).length;
}

async function fetchLiveBook(id: number): Promise<{
  id: number;
  title: string;
  genre: string | null;
  coverUrl: string | null;
  description: string | null;
  visible: boolean;
} | null> {
  try {
    const res = await fetch(`https://ebookgamez.com/api/books/${id}`, {
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const b = await res.json();
    return {
      id: b.id,
      title: b.title,
      genre: b.genre ?? null,
      coverUrl: b.coverUrl ?? null,
      description: b.description ?? null,
      visible: !!b.visible,
    };
  } catch {
    return null;
  }
}

async function resolveDraft(catalogTitle: string, sourceDraftId: number | null) {
  if (sourceDraftId) {
    const [byId] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, sourceDraftId)).limit(1);
    if (byId && (byId.content || "").length > 500) return byId;
  }
  const exact = await db
    .select()
    .from(draftEbooks)
    .where(sql`${draftEbooks.title} = ${catalogTitle} AND ${draftEbooks.content} IS NOT NULL AND length(${draftEbooks.content}) > 500`)
    .orderBy(sql`length(${draftEbooks.content}) desc`)
    .limit(3);
  if (exact[0]) return exact[0];
  const fuzzyKey = catalogTitle.slice(0, 28).replace(/[%_]/g, "");
  const fuzzy = await db
    .select()
    .from(draftEbooks)
    .where(sql`${draftEbooks.title} ilike ${"%" + fuzzyKey + "%"} AND length(${draftEbooks.content}) > 500`)
    .orderBy(sql`length(${draftEbooks.content}) desc`)
    .limit(3);
  return fuzzy[0] || null;
}

function writeListingFile(dir: string, listing: KdpListing, extras: Record<string, string>) {
  const lines = [
    "KDP LISTING COPY-PASTE SHEET",
    "============================",
    "",
    `Catalog ID: ${listing.catalogId}`,
    `Title: ${listing.title}`,
    `Subtitle: ${listing.subtitle}`,
    `Author / Contributor: ${listing.author}`,
    "",
    "--- DESCRIPTION (paste into KDP description; HTML optional) ---",
    listing.description,
    "",
    "--- CATEGORIES (choose up to 2–3 closest matches in KDP UI) ---",
    ...listing.categories.map((c, i) => `${i + 1}. ${c}`),
    "",
    "--- 7 KEYWORDS (paste one per KDP keyword box) ---",
    ...listing.keywords.map((k, i) => `${i + 1}. ${k}`),
    "",
    "--- PRICING SUGGESTIONS (USD) ---",
    `Ebook: $${listing.suggestPriceEbook}`,
    `Paperback: $${listing.suggestPricePaperback}`,
    `Formats to create: ${listing.formats}`,
    "",
    "--- AI DISCLOSURE (required on KDP) ---",
    `AI-generated text: ${listing.aiGeneratedText ? "YES — disclose" : "NO"}`,
    `AI-generated images: ${listing.aiGeneratedImages ? "YES — disclose" : "NO"}`,
    "",
    listing.requiredDisclaimer ? `--- REQUIRED DISCLAIMER ---\n${listing.requiredDisclaimer}\n` : "",
    "--- EXPORT NOTES ---",
    ...Object.entries(extras).map(([k, v]) => `${k}: ${v}`),
    "",
  ];
  fs.writeFileSync(path.join(dir, "kdp-listing.txt"), lines.filter((l) => l !== undefined).join("\n"), "utf8");
}

function writeFixesFile(dir: string, listing: KdpListing, runtimeIssues: string[]) {
  const all = [...listing.blockers, ...runtimeIssues];
  const lines = [
    "AMAZON / KDP — FIX BEFORE UPLOAD",
    "================================",
    "",
    "BLOCKERS (fix these or risk rejection / removal):",
    ...(all.length ? all.map((b, i) => `${i + 1}. ${b}`) : ["(none flagged)"]),
    "",
    "WARNINGS:",
    ...(listing.warnings.length ? listing.warnings.map((w, i) => `${i + 1}. ${w}`) : ["(none)"]),
    "",
    "GLOBAL KDP RULES THAT APPLY TO ALL THESE BOOKS:",
    "1. Disclose AI-generated text and AI-generated images during title setup.",
    "2. Ebook cover = FRONT ONLY (JPG). Ideal 1600×2560. No spine/back/barcode.",
    "3. Paperback needs a WRAP cover (front+spine+back PDF) OR use KDP Cover Creator with the 300 DPI front JPG.",
    "4. Title/subtitle/author on cover MUST match the KDP form fields exactly.",
    "5. Keywords cannot include other author names, 'bestseller', 'free', or unrelated spam.",
    "6. Health / DIY trade books need clear educational disclaimers.",
    "7. Do not upload duplicate interiors under multiple ASINs to manipulate rankings.",
    "8. Interior print images must be ≥ 300 DPI; covers under 500px longest side are rejected.",
    "",
    kdpDimensionChecklistText(),
  ];
  fs.writeFileSync(path.join(dir, "FIXES-NEEDED.txt"), lines.join("\n"), "utf8");
}

async function exportOne(listing: KdpListing, index: number) {
  const folderName = `${String(index).padStart(2, "0")}-${slugify(listing.title)}`;
  const dir = path.join(outRoot, folderName);
  const ebookDir = path.join(dir, "ebook");
  const paperDir = path.join(dir, "paperback");
  fs.mkdirSync(ebookDir, { recursive: true });
  fs.mkdirSync(paperDir, { recursive: true });

  console.log(`\n[${index}/${selectedIds.length}] #${listing.catalogId} ${listing.title}`);

  const live = await fetchLiveBook(listing.catalogId);
  const liveTitle = live?.title || listing.title;

  // Prefer live title. Local catalog IDs often point at DIFFERENT books than production.
  const [localBook] = await db.select().from(books).where(eq(books.id, listing.catalogId)).limit(1);
  const localTitleOk =
    !!localBook?.title &&
    (localBook.title === liveTitle ||
      localBook.title.toLowerCase().includes(listing.title.slice(0, 20).toLowerCase()) ||
      listing.title.toLowerCase().includes(localBook.title.slice(0, 20).toLowerCase()));
  const safeSourceDraftId = localTitleOk ? localBook?.sourceDraftId ?? null : null;

  let draft = await resolveDraft(liveTitle, safeSourceDraftId);
  if (!draft && liveTitle !== listing.title) {
    draft = await resolveDraft(listing.title, null);
  }

  const runtimeIssues: string[] = [];
  const extras: Record<string, string> = {
    "Live title": liveTitle,
    "Live visible": live ? String(live.visible) : "unknown",
    "Local catalog row": localBook
      ? `yes (#${localBook.id}) title="${localBook.title}" match=${localTitleOk}`
      : "missing — using title match",
  };
  if (localBook && !localTitleOk) {
    runtimeIssues.push(
      `LOCAL ID MISMATCH: local #${listing.catalogId} is "${localBook.title}" but live/KDP target is "${liveTitle}". Manuscript resolved by title, not local sourceDraftId.`,
    );
  }

  if (!draft) {
    runtimeIssues.push(
      "NO MANUSCRIPT FOUND LOCALLY. Run this script on Replit (production DATABASE_URL) or sync the draft first.",
    );
    writeListingFile(dir, listing, extras);
    writeFixesFile(dir, listing, runtimeIssues);
    fs.writeFileSync(path.join(dir, "MISSING-MANUSCRIPT.txt"), "Draft content not found in this database.\n", "utf8");
    console.log("  SKIP — no draft content");
    return { ok: false, folder: folderName };
  }

  extras["Draft ID"] = String(draft.id);
  extras["Draft status"] = draft.status || "";
  extras["Draft title"] = draft.title || "";
  extras["Word count"] = String(words(draft.content || ""));

  const h1 = extractFirstH1(draft.content || "");
  if (h1 && !isAcceptableTitleH1Variance(listing.title, h1) && !isAcceptableTitleH1Variance(liveTitle, h1)) {
    runtimeIssues.push(`Title/H1 mismatch — listing "${listing.title}" vs manuscript H1 "${h1}". Fix before KDP.`);
  }

  // Guard: resolved draft title must relate to target
  const draftTitleOk =
    !draft.title ||
    draft.title.toLowerCase().includes(listing.title.slice(0, 18).toLowerCase()) ||
    listing.title.toLowerCase().includes(draft.title.slice(0, 18).toLowerCase()) ||
    (liveTitle && draft.title.toLowerCase().includes(liveTitle.slice(0, 18).toLowerCase()));
  if (!draftTitleOk) {
    runtimeIssues.push(
      `WRONG MANUSCRIPT RISK: resolved draft #${draft.id} titled "${draft.title}" may not be "${listing.title}". Do not upload until verified.`,
    );
  }

  const w = words(draft.content || "");
  const isColoring = /coloring/i.test(listing.title) || /coloring/i.test(draft.genre || "");
  if (!isColoring && w < 8000) {
    runtimeIssues.push(`Thin manuscript (${w} words). Amazon customers expect fuller books for this price point.`);
  }

  // Separate marketing cover — resized to KDP-safe dimensions
  const coverUrl = live?.coverUrl || draft.coverUrl || draft.backgroundUrl || (localTitleOk ? localBook?.coverUrl : null) || null;
  let coverFile = "MISSING";
  if (coverUrl) {
    let buf = await loadCoverBuffer(coverUrl);
    if (!buf && live?.coverUrl?.startsWith("/")) {
      try {
        const res = await fetch(`https://ebookgamez.com${live.coverUrl}`, { signal: AbortSignal.timeout(60_000) });
        if (res.ok) buf = Buffer.from(await res.arrayBuffer());
      } catch {
        /* ignore */
      }
    }
    if (buf) {
      const ext = coverUrl.toLowerCase().includes(".png") ? ".png" : ".jpg";
      fs.writeFileSync(path.join(ebookDir, `cover-front-original${ext}`), buf);
      fs.writeFileSync(path.join(paperDir, `cover-front-original${ext}`), buf);
      try {
        const prepared = await prepareKdpCovers(buf, {
          title: listing.title,
          formats: listing.formats,
        });
        for (const b of prepared.source.blockers) {
          runtimeIssues.push(`Source cover dimension: ${b} — auto-resized for upload.`);
        }
        for (const w of prepared.source.warnings) {
          // warnings only — resized file is what you upload
          extras[`Cover warn`] = (extras[`Cover warn`] ? extras[`Cover warn`] + " | " : "") + w;
        }
        fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
        fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
        fs.writeFileSync(path.join(dir, "COVER-DIMENSIONS.txt"), prepared.reportText, "utf8");
        coverFile = "cover-front-kdp.jpg";
        extras["Ebook cover"] =
          `cover-front-kdp.jpg (${prepared.ebookWidth}×${prepared.ebookHeight}, ${prepared.ebookJpg.length} bytes) — KDP ideal`;
        extras["Paperback front"] =
          `cover-front-300dpi.jpg (${prepared.paperbackWidth}×${prepared.paperbackHeight}, trim ${prepared.trim}) — use Cover Creator`;
        console.log(
          `  Cover → ebook ${prepared.ebookWidth}×${prepared.ebookHeight}, paperback ${prepared.paperbackWidth}×${prepared.paperbackHeight}`,
        );
      } catch (e: any) {
        runtimeIssues.push(`Cover resize failed: ${e?.message || e}. Raw cover saved only.`);
        coverFile = `cover-front-original${ext}`;
      }
    } else {
      runtimeIssues.push("Cover URL present but file could not be loaded.");
    }
  } else {
    runtimeIssues.push("No cover image found.");
  }

  // Ebook manuscript EPUB (separate from marketing cover file)
  try {
    const epubBuf = await generateDistributionEpub(draft.id);
    const epubName = `${slugify(listing.title)}.epub`;
    fs.writeFileSync(path.join(ebookDir, epubName), epubBuf);
    extras["Ebook manuscript"] = epubName;
    console.log(`  EPUB ${epubBuf.length} bytes`);
  } catch (e: any) {
    runtimeIssues.push(`EPUB export failed: ${e?.message || e}`);
    console.log("  EPUB FAIL", e?.message || e);
  }

  // Paperback interior PDF (front cover is separate)
  if (listing.formats === "paperback" || listing.formats === "both") {
    try {
      let contentForPdf = draft.content || "";
      if (listing.requiredDisclaimer && !contentForPdf.includes("DISCLAIMER")) {
        contentForPdf = `# Disclaimer\n\n${listing.requiredDisclaimer}\n\n---\n\n${contentForPdf}`;
      }
      const pdfUrl = await createPdfFromContent(listing.title, contentForPdf);
      const abs = path.join(process.cwd(), pdfUrl.replace(/^\//, ""));
      if (fs.existsSync(abs)) {
        const dest = path.join(paperDir, `${slugify(listing.title)}-interior.pdf`);
        fs.copyFileSync(abs, dest);
        extras["Paperback interior"] = path.basename(dest);
        console.log(`  PDF interior copied`);
      } else {
        runtimeIssues.push("PDF path returned but file missing on disk.");
      }
    } catch (e: any) {
      runtimeIssues.push(`PDF export failed: ${e?.message || e}`);
      console.log("  PDF FAIL", e?.message || e);
    }
  }

  if (isColoring) {
    runtimeIssues.push(
      "Coloring book: also export individual page PNGs from /objstore/coloring-pages/<draftId>/ into paperback/pages/ before final print PDF assembly.",
    );
    const pagesDir = path.join(paperDir, "pages-note.txt");
    fs.writeFileSync(
      pagesDir,
      `Coloring pages live at: /objstore/coloring-pages/${draft.id}/page-XXX.png\nDownload page-001+.png, confirm 40+ unique pages, assemble print PDF at 300 DPI.\n`,
      "utf8",
    );
  }

  writeListingFile(dir, listing, extras);
  writeFixesFile(dir, listing, runtimeIssues);

  fs.writeFileSync(
    path.join(dir, "README.txt"),
    [
      "HOW TO UPLOAD THIS FOLDER TO KDP",
      "================================",
      "",
      "EBOOK:",
      "  1. Manuscript: upload ebook/*.epub",
      "  2. Cover: upload ebook/cover-front-kdp.jpg (1600×2560 — FRONT ONLY)",
      "  3. Copy fields from kdp-listing.txt",
      "  4. Check AI disclosure boxes as listed",
      "",
      "PAPERBACK (softcover):",
      "  1. Interior: upload paperback/*-interior.pdf",
      "  2. Cover: KDP Cover Creator + paperback/cover-front-300dpi.jpg",
      "     OR build a full wrap PDF (front+spine+back+0.125\" bleed)",
      "  3. Same metadata as ebook (you can link ebook + paperback later)",
      "",
      "Read FIXES-NEEDED.txt and COVER-DIMENSIONS.txt before submitting.",
      "",
    ].join("\n"),
    "utf8",
  );

  return { ok: runtimeIssues.filter((i) => listing.blockers.includes(i) || i.startsWith("NO MANUSCRIPT") || i.includes("mismatch") || i.includes("Thin")).length === 0, folder: folderName, issues: runtimeIssues.length };
}

// ── main ────────────────────────────────────────────────────────────────────

fs.mkdirSync(outRoot, { recursive: true });

const guide = `# KDP Amazon Upload Guide (EbookGamez export)

## What Amazon needs (per title)

### Ebook (Kindle)
1. **Manuscript** — EPUB (preferred from this pack) or DOC/DOCX/PDF
2. **Cover** — FRONT ONLY, separate from manuscript  
   - **Use \`ebook/cover-front-kdp.jpg\`** — auto-sized to **1600×2560**
   - Min 625×1000; max 10,000/side; under 50MB; RGB JPEG
   - Title + author on cover must match the form
   - No spine, barcode, or back cover
3. **Metadata** — title, subtitle, author, description, ≤3 categories, ≤7 keywords, AI disclosure

### Paperback (softcover)
1. **Interior PDF** — \`paperback/*-interior.pdf\` (images ≥ 300 DPI)
2. **Cover** — KDP Cover Creator + \`paperback/cover-front-300dpi.jpg\`  
   OR full wrap PDF (back+spine+front + 0.125" bleed)
3. **ISBN** — free KDP ISBN or your own

## Image dimensions (blocking)
See \`KDP-IMAGE-DIMENSIONS.txt\` and each book’s \`COVER-DIMENSIONS.txt\`.
Export auto-resizes covers so Kindle upload should not fail on pixel size.

## AI disclosure
Disclose AI-generated text and images on KDP title setup.

## Do NOT upload until content blockers are cleared
See each \`FIXES-NEEDED.txt\` (health claims, DIY safety, coloring page count, etc.).

## Folder layout
\`\`\`
tmp/kdp-pack/
  01-title-slug/
    README.txt
    kdp-listing.txt
    FIXES-NEEDED.txt
    COVER-DIMENSIONS.txt
    ebook/
      manuscript.epub
      cover-front-kdp.jpg       ← 1600×2560 upload this
      cover-front-original.*
    paperback/
      title-interior.pdf
      cover-front-300dpi.jpg    ← 300 DPI front for Cover Creator
\`\`\`
`;

fs.writeFileSync(path.join(outRoot, "KDP-UPLOAD-GUIDE.md"), guide, "utf8");
fs.writeFileSync(path.join(outRoot, "KDP-IMAGE-DIMENSIONS.txt"), kdpDimensionChecklistText(), "utf8");

const listings = KDP_PACK_BOOKS.filter((b) => selectedIds.includes(b.catalogId));
const manifest: string[] = [
  "index,catalogId,title,folder,formats,ebookPrice,paperbackPrice,aiText,aiImages",
];

let i = 0;
for (const listing of listings) {
  i++;
  const result = await exportOne(listing, i);
  manifest.push(
    [
      i,
      listing.catalogId,
      JSON.stringify(listing.title),
      result.folder,
      listing.formats,
      listing.suggestPriceEbook,
      listing.suggestPricePaperback,
      listing.aiGeneratedText,
      listing.aiGeneratedImages,
    ].join(","),
  );
}

fs.writeFileSync(path.join(outRoot, "MANIFEST.csv"), manifest.join("\n") + "\n", "utf8");

console.log(`\nDone. Pack written to: ${outRoot}`);
console.log("Zip it for transfer:");
console.log(`  Compress-Archive -Path "${outRoot}\\*" -DestinationPath "tmp\\kdp-pack-upload.zip" -Force`);
process.exit(0);
