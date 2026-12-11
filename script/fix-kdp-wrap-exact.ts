/**
 * Rebuild one (or all) paperback wrap covers to EXACT KDP inches.
 *
 * Example (from your error 13.355 x 9.250):
 *   npx tsx --import ./script/load-env.ts script/fix-kdp-wrap-exact.ts --index=1 --width=13.355 --height=9.250
 *   npx tsx --import ./script/load-env.ts script/fix-kdp-wrap-exact.ts --all-from-interiors
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import { createPdfFromContent } from "../server/contentStudio.ts";
import { KDP_UPLOAD_NOW } from "../shared/kdpQueues.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-upload-now");
const DPI = 300;
const BLEED_IN = 0.125;
const TRIM_W_IN = 6;
const TRIM_H_IN = 9;
const SPINE_PER_PAGE = 0.002252; // white paper

function inToPx(n: number) {
  return Math.round(n * DPI);
}
function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function truncate(s: string, n: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1) + "…";
}
function findFolder(index: number): string | null {
  const prefix = String(index).padStart(2, "0") + "-";
  const dirs = fs.readdirSync(outRoot, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith(prefix));
  return dirs[0] ? path.join(outRoot, dirs[0].name) : null;
}

async function countPdfPages(pdfPath: string): Promise<number> {
  const bytes = fs.readFileSync(pdfPath);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}

async function buildExactWrapPdf(opts: {
  frontJpg: Buffer;
  title: string;
  author: string;
  coverWidthIn: number;
  coverHeightIn: number;
}): Promise<Buffer> {
  const bleed = BLEED_IN;
  const trimW = TRIM_W_IN;
  const trimH = TRIM_H_IN;
  // spine fills remaining width exactly
  let spineIn = opts.coverWidthIn - (bleed * 2 + trimW * 2);
  if (spineIn < 0.06) spineIn = 0.06;

  const widthPx = inToPx(opts.coverWidthIn);
  const heightPx = inToPx(opts.coverHeightIn);
  const bleedPx = inToPx(bleed);
  const trimWPx = inToPx(trimW);
  const trimHPx = inToPx(trimH);
  const spinePx = widthPx - bleedPx * 2 - trimWPx * 2;
  // vertical: center trim panel in height if slight mismatch
  const panelY = Math.round((heightPx - trimHPx) / 2);

  const frontArt = await sharp(opts.frontJpg)
    .rotate()
    .resize(trimWPx, trimHPx, { fit: "cover", position: "centre" })
    .jpeg({ quality: 90 })
    .toBuffer();

  const backSvg = `
    <svg width="${trimWPx}" height="${trimHPx}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#1a1a1e"/>
      <text x="50%" y="28%" fill="#f5f5f5" font-size="54" font-family="Georgia, serif" text-anchor="middle">${escapeXml(truncate(opts.title, 42))}</text>
      <text x="50%" y="36%" fill="#c8c8d0" font-size="36" font-family="Georgia, serif" text-anchor="middle">${escapeXml(opts.author)}</text>
      <text x="50%" y="48%" fill="#9a9aa8" font-size="28" font-family="Georgia, serif" text-anchor="middle">A novel from EbookGamez</text>
    </svg>`;
  const backPng = await sharp(Buffer.from(backSvg)).png().toBuffer();

  const fontSize = Math.min(28, Math.max(11, Math.floor(spinePx * 0.5)));
  const spineSvg = `
    <svg width="${spinePx}" height="${trimHPx}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#111114"/>
      <text x="50%" y="50%" fill="#eeeeee" font-size="${fontSize}" font-family="Georgia, serif" text-anchor="middle" dominant-baseline="middle"
        transform="rotate(-90 ${spinePx / 2} ${trimHPx / 2})">${escapeXml(truncate(opts.title, 48))}</text>
    </svg>`;
  const spinePng = await sharp(Buffer.from(spineSvg)).png().toBuffer();

  const png = await sharp({
    create: { width: widthPx, height: heightPx, channels: 3, background: { r: 17, g: 17, b: 20 } },
  })
    .composite([
      { input: backPng, left: bleedPx, top: panelY },
      { input: spinePng, left: bleedPx + trimWPx, top: panelY },
      { input: frontArt, left: bleedPx + trimWPx + spinePx, top: panelY },
    ])
    .png()
    .toBuffer();

  // Exact PDF page size in points (72 pt = 1 in)
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([opts.coverWidthIn * 72, opts.coverHeightIn * 72]);
  const img = await pdf.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: opts.coverWidthIn * 72, height: opts.coverHeightIn * 72 });
  return Buffer.from(await pdf.save());
}

function parseArgs() {
  const indexArg = process.argv.find((a) => a.startsWith("--index="));
  const widthArg = process.argv.find((a) => a.startsWith("--width="));
  const heightArg = process.argv.find((a) => a.startsWith("--height="));
  const allFromInteriors = process.argv.includes("--all-from-interiors");
  return {
    index: indexArg ? parseInt(indexArg.split("=")[1], 10) : null,
    width: widthArg ? parseFloat(widthArg.split("=")[1]) : null,
    height: heightArg ? parseFloat(heightArg.split("=")[1]) : 9.25,
    allFromInteriors,
  };
}

async function ensureInterior(folder: string, draftId: number, title: string): Promise<string | null> {
  const paperDir = path.join(folder, "paperback");
  fs.mkdirSync(paperDir, { recursive: true });
  const existing = fs.readdirSync(paperDir).find((f) => f.endsWith("-interior.pdf") || f === "interior.pdf");
  if (existing) return path.join(paperDir, existing);

  const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, draftId)).limit(1);
  if (!draft?.content) return null;
  console.log(`  generating interior PDF…`);
  const pdfUrl = await createPdfFromContent(title, draft.content);
  const abs = path.join(process.cwd(), pdfUrl.replace(/^\//, ""));
  if (!fs.existsSync(abs)) return null;
  const dest = path.join(paperDir, "interior.pdf");
  fs.copyFileSync(abs, dest);
  return dest;
}

async function rebuildOne(index: number, coverWidthIn: number, coverHeightIn: number) {
  const item = KDP_UPLOAD_NOW[index - 1];
  if (!item) throw new Error(`No book at index ${index}`);
  const folder = findFolder(index);
  if (!folder) throw new Error(`Missing folder for index ${index}`);
  const paperDir = path.join(folder, "paperback");
  const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
  const title = draft?.title || item.title;

  let front =
    (fs.existsSync(path.join(paperDir, "cover-front-300dpi.jpg")) &&
      fs.readFileSync(path.join(paperDir, "cover-front-300dpi.jpg"))) ||
    (fs.existsSync(path.join(folder, "ebook", "cover-front-kdp.jpg")) &&
      fs.readFileSync(path.join(folder, "ebook", "cover-front-kdp.jpg")));
  if (!front) throw new Error("No front cover image");

  const pdf = await buildExactWrapPdf({
    frontJpg: front as Buffer,
    title,
    author: "EbookGamez",
    coverWidthIn,
    coverHeightIn,
  });
  const out = path.join(paperDir, "cover-wrap-print-ready.pdf");
  fs.writeFileSync(out, pdf);
  fs.writeFileSync(
    path.join(paperDir, "COVER-WRAP-NOTES.txt"),
    [
      "FIXED to KDP exact cover size",
      `Cover size: ${coverWidthIn.toFixed(3)} x ${coverHeightIn.toFixed(3)} inches`,
      `Trim: 6x9 with 0.125 bleed`,
      `Spine inches: ${(coverWidthIn - 12.25).toFixed(3)}`,
      "",
      "Upload cover-wrap-print-ready.pdf",
      "Barcode: leave UNCHECKED",
      "",
    ].join("\n"),
    "utf8",
  );
  console.log(`[${index}] wrote ${out} (${pdf.length} bytes) @ ${coverWidthIn}x${coverHeightIn} in`);
}

async function main() {
  const args = parseArgs();

  if (args.index && args.width) {
    await rebuildOne(args.index, args.width, args.height || 9.25);
    process.exit(0);
  }

  if (args.allFromInteriors) {
    for (let i = 1; i <= KDP_UPLOAD_NOW.length; i++) {
      const item = KDP_UPLOAD_NOW[i - 1];
      const folder = findFolder(i);
      if (!folder) continue;
      console.log(`\n[${i}] ${item.title.slice(0, 50)}`);
      const interior = await ensureInterior(folder, item.draftId, item.title);
      let pages = 250;
      if (interior) {
        pages = await countPdfPages(interior);
        console.log(`  interior pages=${pages}`);
      }
      const spineIn = pages * SPINE_PER_PAGE;
      const widthIn = BLEED_IN * 2 + TRIM_W_IN * 2 + spineIn;
      const heightIn = BLEED_IN * 2 + TRIM_H_IN;
      await rebuildOne(i, Number(widthIn.toFixed(3)), Number(heightIn.toFixed(3)));
    }
    process.exit(0);
  }

  // Default: fix the reported error size for book 1 AND rebuild all from word-count with cream? 
  // Rebuild the reported exact size for ALL using a helper note — user error was 13.355x9.250
  console.log("Usage:");
  console.log("  --index=1 --width=13.355 --height=9.250");
  console.log("  --all-from-interiors");
  process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
