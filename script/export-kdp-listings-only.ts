/**
 * Always-works local export: listing sheets + FIXES for every KDP pack book.
 * Does NOT need manuscripts/DB. Pair with export-kdp-pack.ts on Replit for files.
 *
 *   npx tsx script/export-kdp-listings-only.ts
 */
import fs from "fs";
import path from "path";
import { KDP_PACK_BOOKS } from "../shared/kdpBookPack.ts";
import { kdpDimensionChecklistText, suggestPaperbackTrim, KDP_PAPERBACK_FRONT_300DPI } from "../shared/kdpCoverDimensions.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-pack");
fs.mkdirSync(outRoot, { recursive: true });

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

const reportLines: string[] = [
  "KDP AMAZON — WHAT WILL GET THESE BOOKS TURNED AWAY",
  "====================================================",
  "",
  "Amazon will not auto-approve AI library books. Below is the rejection-risk",
  "audit for every title in your two priority lists. Fix blockers BEFORE upload.",
  "",
  "GLOBAL (applies to every book)",
  "------------------------------",
  "1. Disclose AI-generated TEXT and AI-generated IMAGES on KDP title setup.",
  "2. Ebook cover = FRONT ONLY JPG/PNG. Title/author on cover must match form.",
  "3. Paperback needs WRAP cover (or KDP Cover Creator) + interior PDF @ 300 DPI.",
  "4. No unsubstantiated disease cure/treat/prevent claims in title, cover, or description.",
  "5. Keywords: max 7; no competitor author names, no “bestseller”, no “free”.",
  "6. Categories: pick up to 2–3 closest browse paths in the KDP UI.",
  "7. Do not upload the same interior under multiple titles to game search.",
  "8. IMAGE DIMENSIONS — see KDP-IMAGE-DIMENSIONS.txt (ebook 1600×2560; print ≥300 DPI).",
  "",
  "File layout Amazon expects",
  "-------------------------",
  "EBOOK:     manuscript.epub  +  cover-front-kdp.jpg (1600×2560 SEPARATE)",
  "PAPERBACK: interior.pdf     +  Cover Creator with cover-front-300dpi.jpg OR wrap PDF",
  "",
];

let i = 0;
for (const b of KDP_PACK_BOOKS) {
  i++;
  const folder = `${String(i).padStart(2, "0")}-${slugify(b.title)}`;
  const dir = path.join(outRoot, folder);
  fs.mkdirSync(path.join(dir, "ebook"), { recursive: true });
  fs.mkdirSync(path.join(dir, "paperback"), { recursive: true });

  const listing = [
    "KDP LISTING COPY-PASTE SHEET",
    "============================",
    "",
    `Catalog ID: ${b.catalogId}`,
    `Title: ${b.title}`,
    `Subtitle: ${b.subtitle}`,
    `Author: ${b.author}`,
    "",
    "--- DESCRIPTION ---",
    b.description,
    "",
    "--- CATEGORIES (pick 2–3 in KDP) ---",
    ...b.categories.map((c, n) => `${n + 1}. ${c}`),
    "",
    "--- 7 KEYWORDS ---",
    ...b.keywords.map((k, n) => `${n + 1}. ${k}`),
    "",
    `Suggested ebook price: $${b.suggestPriceEbook}`,
    `Suggested paperback price: $${b.suggestPricePaperback}`,
    `Formats: ${b.formats}`,
    "",
    `AI-generated text: ${b.aiGeneratedText ? "YES — disclose" : "NO"}`,
    `AI-generated images: ${b.aiGeneratedImages ? "YES — disclose" : "NO"}`,
    "",
    b.requiredDisclaimer ? `--- REQUIRED DISCLAIMER ---\n${b.requiredDisclaimer}\n` : "",
    "MANUSCRIPT / COVER FILES:",
    "  Run on Replit with production DB:",
    "    npx tsx --import ./script/load-env.ts script/export-kdp-pack.ts --ids=" + b.catalogId,
    "  Or download EPUB from Content Studio / live book page, and save cover separately.",
    "",
  ].join("\n");

  const trim = suggestPaperbackTrim(b.formats, b.title);
  const paper = KDP_PAPERBACK_FRONT_300DPI[trim];
  const fixes = [
    "AMAZON / KDP — FIX BEFORE UPLOAD",
    "================================",
    "",
    "BLOCKERS:",
    ...(b.blockers.length ? b.blockers.map((x, n) => `${n + 1}. ${x}`) : ["(none)"]),
    "",
    "IMAGE DIMENSION BLOCKERS (will fail KDP upload if wrong):",
    "1. Ebook cover must be JPEG/PNG, FRONT ONLY, ideally 1600×2560 (min 625×1000).",
    "2. Longest side under 500px = hard reject / cover will not display.",
    "3. File over 50MB = reject.",
    `4. Paperback front for this title: ${paper.label} → ${paper.width}×${paper.height} px @ 300 DPI.`,
    "5. Paperback wrap needs full back+spine+front PDF with 0.125\" bleed — or use Cover Creator.",
    "6. Interior images in print PDF must be ≥ 300 DPI.",
    "",
    "WARNINGS:",
    ...(b.warnings.length ? b.warnings.map((x, n) => `${n + 1}. ${x}`) : ["(none)"]),
    "",
    kdpDimensionChecklistText(),
  ].join("\n");

  fs.writeFileSync(path.join(dir, "kdp-listing.txt"), listing, "utf8");
  fs.writeFileSync(path.join(dir, "FIXES-NEEDED.txt"), fixes, "utf8");
  fs.writeFileSync(
    path.join(dir, "README.txt"),
    [
      "Upload order for this book",
      "==========================",
      "1. Read FIXES-NEEDED.txt and clear blockers.",
      "2. Put manuscript in ebook/ (EPUB) and paperback/ (interior PDF).",
      "3. Put FRONT cover JPG in both folders (separate from manuscript).",
      "4. Copy metadata from kdp-listing.txt into KDP.",
      "5. Check AI disclosure boxes.",
      "6. Submit ebook and/or paperback.",
      "",
    ].join("\n"),
    "utf8",
  );

  reportLines.push(`#${b.catalogId} — ${b.title}`);
  reportLines.push(`  Formats: ${b.formats} | Ebook $${b.suggestPriceEbook} | Paperback $${b.suggestPricePaperback}`);
  reportLines.push(`  Folder: ${folder}/`);
  if (b.blockers.length) {
    reportLines.push("  MUST FIX:");
    for (const bl of b.blockers) reportLines.push(`    - ${bl}`);
  } else {
    reportLines.push("  MUST FIX: (no hard blockers listed — still disclose AI + match cover metadata)");
  }
  if (b.warnings.length) {
    reportLines.push("  Watch:");
    for (const w of b.warnings) reportLines.push(`    - ${w}`);
  }
  reportLines.push("");
}

const guide = `# KDP Upload Guide (EbookGamez)

## What Amazon needs

### Ebook (Kindle)
| Asset | Spec |
|-------|------|
| Manuscript | EPUB (preferred), or DOC/DOCX/PDF |
| Cover | FRONT ONLY JPG/PNG, separate file. ~1600×2560. Title + author must match form. No spine/barcode. |
| Description | From \`kdp-listing.txt\` |
| Categories | Up to 3 |
| Keywords | Exactly up to 7 phrases |
| AI disclosure | Required for these books (text + images) |

### Paperback (softcover)
| Asset | Spec |
|-------|------|
| Interior | PDF, 300 DPI images, embedded fonts, no crop marks |
| Cover | Full WRAP PDF (front+spine+back) OR KDP Cover Creator + front JPG |
| ISBN | Free KDP ISBN or your own |
| Trim | Common: 6×9" (novels/guides) or 8.5×11" (workbooks/coloring) |

## High-rejection categories in THIS pack
1. **Health / GLP-1 / perimenopause / anxiety / ADHD** — no cure/treat claims; disclaimers required
2. **Trade DIY (electrical / plumbing / HVAC)** — safety + licensed-pro disclaimers
3. **Coloring** — enough unique pages; print-ready 300 DPI; not thin low-content spam
4. **School workbooks** — educator review; answer keys; paperback first

## How to get manuscript files
On Replit (production database):
\`\`\`bash
npx tsx --import ./script/load-env.ts script/export-kdp-pack.ts
\`\`\`
That writes EPUB + PDF + cover into each book folder next to these listing sheets.
`;

fs.writeFileSync(path.join(outRoot, "KDP-UPLOAD-GUIDE.md"), guide, "utf8");
fs.writeFileSync(path.join(outRoot, "KDP-REJECTION-AUDIT.txt"), reportLines.join("\n"), "utf8");
fs.writeFileSync(path.join(outRoot, "KDP-IMAGE-DIMENSIONS.txt"), kdpDimensionChecklistText(), "utf8");

const manifest = [
  "index,catalogId,title,folder,formats,ebookPrice,paperbackPrice",
  ...KDP_PACK_BOOKS.map((b, idx) => {
    const folder = `${String(idx + 1).padStart(2, "0")}-${slugify(b.title)}`;
    return [idx + 1, b.catalogId, JSON.stringify(b.title), folder, b.formats, b.suggestPriceEbook, b.suggestPricePaperback].join(",");
  }),
];
fs.writeFileSync(path.join(outRoot, "MANIFEST.csv"), manifest.join("\n") + "\n", "utf8");

console.log(`Wrote ${KDP_PACK_BOOKS.length} book folders → ${outRoot}`);
console.log(`Audit: ${path.join(outRoot, "KDP-REJECTION-AUDIT.txt")}`);
