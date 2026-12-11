/**
 * Rebuild ALL wrap covers using the KDP scale factor proven on Bookshop:
 * Our interior was 240 pages → KDP expected 13.355" (≈491 pages).
 * Scale factor ≈ 491/240 applied to every book's interior page count.
 *
 *   npx tsx --import ./script/load-env.ts script/fix-all-wraps-kdp-scale.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import { KDP_UPLOAD_NOW } from "../shared/kdpQueues.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-upload-now");
const DPI = 300;
const BLEED = 0.125;
const TRIM_W = 6;
const TRIM_H = 9;
const SPINE_PER_PAGE = 0.002252;
/** Bookshop: our 240 pages → KDP wanted 13.355" → ~490.67 pages */
const KDP_PAGE_SCALE = 490.67 / 240;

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

async function countPages(pdfPath: string): Promise<number> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath), { ignoreEncryption: true });
  return doc.getPageCount();
}

async function buildExact(opts: {
  frontJpg: Buffer;
  title: string;
  author: string;
  coverWidthIn: number;
  coverHeightIn: number;
}): Promise<Buffer> {
  const widthPx = inToPx(opts.coverWidthIn);
  const heightPx = inToPx(opts.coverHeightIn);
  const bleedPx = inToPx(BLEED);
  const trimWPx = inToPx(TRIM_W);
  const trimHPx = inToPx(TRIM_H);
  const spinePx = Math.max(8, widthPx - bleedPx * 2 - trimWPx * 2);
  const panelY = Math.round((heightPx - trimHPx) / 2);

  const frontArt = await sharp(opts.frontJpg)
    .rotate()
    .resize(trimWPx, trimHPx, { fit: "cover", position: "centre" })
    .jpeg({ quality: 90 })
    .toBuffer();

  const backSvg = `<svg width="${trimWPx}" height="${trimHPx}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#1a1a1e"/>
    <text x="50%" y="28%" fill="#f5f5f5" font-size="54" font-family="Georgia, serif" text-anchor="middle">${escapeXml(truncate(opts.title, 42))}</text>
    <text x="50%" y="36%" fill="#c8c8d0" font-size="36" font-family="Georgia, serif" text-anchor="middle">${escapeXml(opts.author)}</text>
    <text x="50%" y="48%" fill="#9a9aa8" font-size="28" font-family="Georgia, serif" text-anchor="middle">A novel from EbookGamez</text>
  </svg>`;
  const backPng = await sharp(Buffer.from(backSvg)).png().toBuffer();

  const fontSize = Math.min(28, Math.max(11, Math.floor(spinePx * 0.5)));
  const spineSvg = `<svg width="${spinePx}" height="${trimHPx}" xmlns="http://www.w3.org/2000/svg">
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

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([opts.coverWidthIn * 72, opts.coverHeightIn * 72]);
  const img = await pdf.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: opts.coverWidthIn * 72, height: opts.coverHeightIn * 72 });
  return Buffer.from(await pdf.save());
}

async function main() {
  const summary: string[] = [
    "ALL WRAP COVERS UPDATED TO KDP SCALE (Bookshop-proven)",
    `Scale factor: ${KDP_PAGE_SCALE.toFixed(4)} (240 local pages → KDP ~491 / 13.355" wide)`,
    "YOUR front cover art is preserved on every wrap.",
    "",
  ];

  for (let i = 1; i <= KDP_UPLOAD_NOW.length; i++) {
    const item = KDP_UPLOAD_NOW[i - 1];
    const folder = findFolder(i);
    if (!folder) {
      console.log(`[${i}] missing folder`);
      continue;
    }
    const paperDir = path.join(folder, "paperback");
    const interiorPath = path.join(paperDir, "interior.pdf");
    let localPages = 240;
    if (fs.existsSync(interiorPath)) {
      localPages = await countPages(interiorPath);
    }
    const kdpPages = Math.round(localPages * KDP_PAGE_SCALE);
    const spineIn = kdpPages * SPINE_PER_PAGE;
    const widthIn = Number((BLEED * 2 + TRIM_W * 2 + spineIn).toFixed(3));
    const heightIn = 9.25;

    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    const title = draft?.title || item.title;
    const frontPath = path.join(paperDir, "cover-front-300dpi.jpg");
    const ebookFront = path.join(folder, "ebook", "cover-front-kdp.jpg");
    const front = fs.existsSync(frontPath)
      ? fs.readFileSync(frontPath)
      : fs.existsSync(ebookFront)
        ? fs.readFileSync(ebookFront)
        : null;
    if (!front) {
      console.log(`[${i}] no front art`);
      continue;
    }

    const pdf = await buildExact({
      frontJpg: front,
      title,
      author: "EbookGamez",
      coverWidthIn: widthIn,
      coverHeightIn: heightIn,
    });
    const out = path.join(paperDir, "cover-wrap-print-ready.pdf");
    fs.writeFileSync(out, pdf);
    fs.writeFileSync(path.join(paperDir, `cover-wrap-${widthIn}x${heightIn}.pdf`), pdf);
    fs.writeFileSync(
      path.join(paperDir, "COVER-WRAP-NOTES.txt"),
      [
        "KDP-scaled wrap cover (your front art kept)",
        `Local interior pages: ${localPages}`,
        `KDP-scaled pages used for spine: ${kdpPages}`,
        `Cover size: ${widthIn} x ${heightIn} inches`,
        "Upload: cover-wrap-print-ready.pdf",
        "Barcode: leave UNCHECKED",
        "",
      ].join("\n"),
      "utf8",
    );
    console.log(`[${i}] local=${localPages} kdp~${kdpPages} → ${widthIn}x${heightIn}`);
    summary.push(`${String(i).padStart(2, "0")}. ${title.slice(0, 55)} | ${widthIn}x${heightIn} | localPages=${localPages}`);
  }

  fs.writeFileSync(path.join(outRoot, "WRAP-COVERS-UPDATED.txt"), summary.join("\n") + "\n", "utf8");
  console.log("\nAll wraps updated.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
