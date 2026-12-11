/**
 * Build print-ready paperback WRAP cover PDFs (back + spine + front)
 * for KDP "Upload a cover you already have (print-ready PDF only)".
 *
 * Trim: 6x9", white paper spine formula, 0.125" bleed, 300 DPI.
 * Leaves lower-back clear for KDP barcode (do NOT check "cover includes barcode").
 *
 *   npx tsx --import ./script/load-env.ts script/build-kdp-paperback-wrap-covers.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import { KDP_UPLOAD_NOW } from "../shared/kdpQueues.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-upload-now");
const DPI = 300;
const BLEED_IN = 0.125;
const TRIM_W_IN = 6;
const TRIM_H_IN = 9;
/** KDP white paper approximate inches per page */
const SPINE_PER_PAGE_IN = 0.002252;

function inToPx(inches: number): number {
  return Math.round(inches * DPI);
}

function estimatePages(wordCount: number): number {
  // ~300 words/page for 6x9 trade; clamp for valid paperback
  const est = Math.max(24, Math.round(wordCount / 300));
  // even page counts preferred by some printers; KDP allows odd
  return Math.min(828, est);
}

function findFolder(index: number): string | null {
  const prefix = String(index).padStart(2, "0") + "-";
  const dirs = fs
    .readdirSync(outRoot, { withFileTypes: true })
    .filter((x) => x.isDirectory() && x.name.startsWith(prefix));
  return dirs[0] ? path.join(outRoot, dirs[0].name) : null;
}

async function buildWrapPng(opts: {
  frontJpg: Buffer;
  title: string;
  author: string;
  pages: number;
}): Promise<{ png: Buffer; widthPx: number; heightPx: number; spinePx: number }> {
  const bleed = inToPx(BLEED_IN);
  const trimW = inToPx(TRIM_W_IN);
  const trimH = inToPx(TRIM_H_IN);
  const spinePx = Math.max(1, inToPx(opts.pages * SPINE_PER_PAGE_IN));
  const widthPx = bleed + trimW + spinePx + trimW + bleed;
  const heightPx = bleed + trimH + bleed;

  const frontX = bleed + trimW + spinePx;
  const panelY = bleed;

  // Fit cover art into front panel
  const frontArt = await sharp(opts.frontJpg)
    .rotate()
    .resize(trimW, trimH, { fit: "cover", position: "centre" })
    .jpeg({ quality: 90 })
    .toBuffer();

  // Back panel: dark solid + title (leave bottom ~1.2" clear for barcode)
  const backSvg = `
    <svg width="${trimW}" height="${trimH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#1a1a1e"/>
      <text x="50%" y="28%" fill="#f5f5f5" font-size="54" font-family="Georgia, serif" text-anchor="middle">
        ${escapeXml(truncate(opts.title, 42))}
      </text>
      <text x="50%" y="36%" fill="#c8c8d0" font-size="36" font-family="Georgia, serif" text-anchor="middle">
        ${escapeXml(opts.author)}
      </text>
      <text x="50%" y="48%" fill="#9a9aa8" font-size="28" font-family="Georgia, serif" text-anchor="middle">
        A novel from EbookGamez
      </text>
    </svg>`;
  const backPng = await sharp(Buffer.from(backSvg)).png().toBuffer();

  // Spine: vertical title
  const spineSvg = `
    <svg width="${spinePx}" height="${trimH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#111114"/>
      <text x="50%" y="50%" fill="#eeeeee" font-size="${Math.min(28, Math.max(12, Math.floor(spinePx * 0.55)))}"
        font-family="Georgia, serif" text-anchor="middle" dominant-baseline="middle"
        transform="rotate(-90 ${spinePx / 2} ${trimH / 2})">
        ${escapeXml(truncate(opts.title, 48))}
      </text>
    </svg>`;
  const spinePng = await sharp(Buffer.from(spineSvg)).png().toBuffer();

  const composed = await sharp({
    create: {
      width: widthPx,
      height: heightPx,
      channels: 3,
      background: { r: 17, g: 17, b: 20 },
    },
  })
    .composite([
      { input: backPng, left: bleed, top: panelY },
      { input: spinePng, left: bleed + trimW, top: panelY },
      { input: frontArt, left: frontX, top: panelY },
    ])
    .png()
    .toBuffer();

  return { png: composed, widthPx, heightPx, spinePx };
}

function truncate(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1) + "…";
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function pngToPdf(png: Buffer, widthPx: number, heightPx: number): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const widthPt = (widthPx / DPI) * 72;
  const heightPt = (heightPx / DPI) * 72;
  const page = pdf.addPage([widthPt, heightPt]);
  const img = await pdf.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: widthPt, height: heightPt });
  const bytes = await pdf.save();
  return Buffer.from(bytes);
}

async function main() {
  let i = 0;
  let ok = 0;
  for (const item of KDP_UPLOAD_NOW) {
    i++;
    const folder = findFolder(i);
    if (!folder) {
      console.log(`[${i}] missing folder`);
      continue;
    }
    const paperDir = path.join(folder, "paperback");
    fs.mkdirSync(paperDir, { recursive: true });

    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    const title = draft?.title || item.title;
    const author = "EbookGamez";
    const words = (draft?.content || "").trim().split(/\s+/).filter(Boolean).length;
    const pages = estimatePages(words || 60000);

    const frontPath = path.join(paperDir, "cover-front-300dpi.jpg");
    const ebookFront = path.join(folder, "ebook", "cover-front-kdp.jpg");
    let frontBuf: Buffer | null = null;
    if (fs.existsSync(frontPath)) frontBuf = fs.readFileSync(frontPath);
    else if (fs.existsSync(ebookFront)) frontBuf = fs.readFileSync(ebookFront);
    if (!frontBuf) {
      console.log(`[${i}] no front image`);
      continue;
    }

    const wrap = await buildWrapPng({ frontJpg: frontBuf, title, author, pages });
    const pdf = await pngToPdf(wrap.png, wrap.widthPx, wrap.heightPx);
    const outPdf = path.join(paperDir, "cover-wrap-print-ready.pdf");
    fs.writeFileSync(outPdf, pdf);
    fs.writeFileSync(
      path.join(paperDir, "COVER-WRAP-NOTES.txt"),
      [
        "PAPERBACK COVER PDF (print-ready wrap)",
        "====================================",
        `File: cover-wrap-print-ready.pdf`,
        `Trim: 6" x 9"`,
        `Estimated page count used for spine: ${pages}`,
        `Spine width px @300dpi: ${wrap.spinePx}`,
        "",
        "On KDP:",
        '  Choose: "Upload a cover you already have (print-ready PDF only)"',
        "  Upload: cover-wrap-print-ready.pdf",
        "  Barcode: LEAVE UNCHECKED (let Amazon add barcode)",
        "",
        "OR use Cover Creator with cover-front-300dpi.jpg if you prefer.",
        "",
        "NOTE: After you upload the interior PDF, if real page count differs a lot,",
        "regenerate the wrap spine or switch to Cover Creator for exact spine.",
        "",
      ].join("\n"),
      "utf8",
    );
    console.log(`[${i}] OK pages~${pages} → ${path.basename(outPdf)} (${pdf.length} bytes)`);
    ok++;
  }

  fs.writeFileSync(
    path.join(outRoot, "PAPERBACK-COVER-PDF-README.txt"),
    [
      "PAPERBACK COVER = PDF WRAP (or Cover Creator)",
      "============================================",
      "KDP will NOT accept a JPG for paperback cover upload.",
      "It needs a single PDF: back + spine + front.",
      "",
      "Each book folder now has:",
      "  paperback/cover-wrap-print-ready.pdf   ← upload this",
      "  paperback/cover-front-300dpi.jpg       ← for Cover Creator alternative",
      "",
      "Barcode checkbox: leave UNCHECKED so Amazon adds the barcode.",
      "",
    ].join("\n"),
    "utf8",
  );

  console.log(`\nDone ${ok}/${KDP_UPLOAD_NOW.length} wrap PDFs`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
