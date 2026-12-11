/**
 * Cheap-path KDP export: fiction titles only.
 *   npx tsx --import ./script/load-env.ts script/export-kdp-fiction-batch.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { generateDistributionEpub, validateEpubOpf } from "../server/epubGenerator.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { getKdpListing } from "../shared/kdpBookPack.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";

const BOOKS = [
  { catalogId: 620, draftId: 630, slug: "the-bookshop-on-maple-street" },
  { catalogId: 678, draftId: 629, slug: "dancing-in-the-rain-at-midnight" },
  { catalogId: 658, draftId: 635, slug: "the-house-that-remembers" },
  { catalogId: 626, draftId: 640, slug: "the-memory-merchant" },
  { catalogId: 711, draftId: 708, slug: "the-neighbors-lie" },
  { catalogId: 713, draftId: 709, slug: "the-last-upload" },
] as const;

const outRoot = path.join(process.cwd(), "tmp", "kdp-fiction-ready");

async function validateEpub(buf: Buffer): Promise<string[]> {
  const issues: string[] = [];
  const zip = await JSZip.loadAsync(buf);
  const opf = await zip.file("OEBPS/content.opf")?.async("string");
  if (!opf) {
    issues.push("Missing OEBPS/content.opf");
    return issues;
  }
  issues.push(...validateEpubOpf(opf));
  const hasCoverImage = /id="cover-image"/.test(opf);
  const coverJpg = zip.file("OEBPS/images/cover.jpg");
  if (hasCoverImage && !coverJpg) issues.push("cover-image listed but cover.jpg missing");
  if (coverJpg) {
    const bytes = await coverJpg.async("nodebuffer");
    // JPEG magic FF D8
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) issues.push("cover.jpg is not a real JPEG");
  }
  // Caption-only leftovers that look like broken placeholders
  for (const [name, file] of Object.entries(zip.files)) {
    if (!name.endsWith(".xhtml") || file.dir) continue;
    const html = await file.async("string");
    if (/\[Illustration:/i.test(html)) issues.push(`${name} still has caption-only [Illustration:] text`);
  }
  return issues;
}

async function main() {
  fs.mkdirSync(outRoot, { recursive: true });
  const summary: string[] = [
    "KDP FICTION BATCH — UPLOAD THESE",
    "================================",
    "Scope: fiction only. Hold everything else.",
    "",
  ];

  for (const b of BOOKS) {
    const listing = getKdpListing(b.catalogId);
    const folder = path.join(outRoot, `${b.catalogId}-${b.slug}`);
    const ebookDir = path.join(folder, "ebook");
    fs.mkdirSync(ebookDir, { recursive: true });
    console.log(`\n#${b.catalogId} draft ${b.draftId} ${b.slug}`);

    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, b.draftId)).limit(1);
    if (!draft?.content || draft.content.length < 1000) {
      console.log("  SKIP — no content");
      summary.push(`#${b.catalogId} SKIP — missing manuscript`);
      continue;
    }

    // Listing sheet
    if (listing) {
      fs.writeFileSync(
        path.join(folder, "kdp-listing.txt"),
        [
          `Title: ${listing.title}`,
          `Subtitle: ${listing.subtitle}`,
          `Author: ${listing.author}`,
          "",
          "DESCRIPTION:",
          listing.description,
          "",
          "CATEGORIES:",
          ...listing.categories.map((c, i) => `${i + 1}. ${c}`),
          "",
          "7 KEYWORDS:",
          ...listing.keywords.map((k, i) => `${i + 1}. ${k}`),
          "",
          `Suggest ebook price: $${listing.suggestPriceEbook}`,
          "AI-generated text: YES — disclose",
          "AI-generated images: YES — disclose",
          "",
        ].join("\n"),
        "utf8",
      );
    }

    // Cover (KDP-sized)
    const coverUrl = draft.coverUrl || draft.backgroundUrl;
    const rawCover = await loadCoverBuffer(coverUrl);
    if (rawCover) {
      const prepared = await prepareKdpCovers(rawCover, { title: draft.title, formats: "ebook" });
      fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
      fs.writeFileSync(path.join(folder, "COVER-DIMENSIONS.txt"), prepared.reportText, "utf8");
      console.log(`  cover ${prepared.ebookWidth}x${prepared.ebookHeight}`);
    } else {
      console.log("  WARN no cover");
    }

    // EPUB
    const epubBuf = await generateDistributionEpub(b.draftId);
    const epubName = `${b.slug}.epub`;
    fs.writeFileSync(path.join(ebookDir, epubName), epubBuf);
    const issues = await validateEpub(epubBuf);
    console.log(`  epub ${epubBuf.length} bytes; validate: ${issues.length ? issues.join("; ") : "OK"}`);

    fs.writeFileSync(
      path.join(folder, "README.txt"),
      [
        "UPLOAD TO KDP (ebook)",
        "1. Manuscript: ebook/" + epubName,
        "2. Cover: ebook/cover-front-kdp.jpg (FRONT ONLY)",
        "3. Paste fields from kdp-listing.txt",
        "4. Disclose AI-generated text and images",
        issues.length ? "\nVALIDATION WARNINGS:\n" + issues.map((i) => "- " + i).join("\n") : "\nEPUB validation: OK",
        "",
      ].join("\n"),
      "utf8",
    );

    summary.push(
      `#${b.catalogId} ${draft.title}`,
      `  folder: ${path.basename(folder)}`,
      `  epub: ${epubBuf.length} bytes | ${issues.length ? "WARN: " + issues.join("; ") : "validated OK"}`,
      "",
    );
  }

  fs.writeFileSync(path.join(outRoot, "UPLOAD-THESE.txt"), summary.join("\n"), "utf8");
  console.log(`\nDone → ${outRoot}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
