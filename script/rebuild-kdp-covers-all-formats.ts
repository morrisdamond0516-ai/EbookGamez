/**
 * Rebuild KDP covers for ALL THREE formats (ebook, paperback, hardcover) from the TRUE art
 * (frame / matte / wall removed — see server/kdpCoverArt.ts), for tmp/kdp-upload-now.
 *
 *   node script/run-tsx.mjs script/rebuild-kdp-covers-all-formats.ts            # all 40
 *   node script/run-tsx.mjs script/rebuild-kdp-covers-all-formats.ts --only=1,5  # subset
 *
 * Writes per book folder:
 *   ebook/cover-front-kdp.jpg            1600x2560 (Kindle marketing cover, FRONT ONLY)
 *   ebook/cover-front-original.png       untouched source (so re-runs never compound crops)
 *   UPLOAD-2-COVER.jpg                   copy of the ebook cover
 *   <epub>                               internal OEBPS/images/cover.jpg replaced too
 *   paperback/cover-front-300dpi.jpg     6x9 trim front (Cover Creator)
 *   paperback/cover-wrap-print-ready.pdf back+spine+front, 0.125" bleed
 *   hardcover/cover-wrap-hardcover-print-ready.pdf  case-laminate wrap (0.591" wrap, hinge, boards)
 *   hardcover/cover-front-board-300dpi.jpg
 * Old files are copied to tmp/_cover-backup-before-border-fix/ first.
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { writeDistributionEpubZip } from "../server/epubGenerator.ts";
import { eq } from "drizzle-orm";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { KDP_UPLOAD_NOW, KDP_KIDS_UPLOAD_NOW } from "../shared/kdpQueues.ts";
import { KDP_ART_RECTS, KDP_CROP_LIMIT_BY_DRAFT } from "../shared/kdpArtRects.ts";
import { buildCoverArtSet, HARDCOVER_6X9, type CoverArtSet } from "../server/kdpCoverArt.ts";

// `--pack=kids` rebuilds tmp/kdp-kids-upload-now instead of the 40-book adult pack.
const KIDS = process.argv.includes("--pack=kids");
const OUT_ROOT = path.join(process.cwd(), "tmp", KIDS ? "kdp-kids-upload-now" : "kdp-upload-now");
const BACKUP_ROOT = path.join(
  process.cwd(),
  "tmp",
  KIDS ? "_cover-backup-kids-before-border-fix" : "_cover-backup-before-border-fix",
);
const ITEMS: { draftId: number; title: string }[] = KIDS ? KDP_KIDS_UPLOAD_NOW : KDP_UPLOAD_NOW;
const DPI = 300;
const BLEED_IN = 0.125;
const TRIM_W_IN = 6;
const TRIM_H_IN = 9;
const SPINE_PER_PAGE_IN = 0.002252; // white paper, B&W
const KDP_PAGE_SCALE = 490.67 / 240; // proven on Bookshop (local 240 pp -> KDP 491 pp)
const inPx = (n: number) => Math.round(n * DPI);
const r3 = (n: number) => Number(n.toFixed(3));

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function truncate(s: string, n: number) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
}
function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else cur = (cur + " " + w).trim();
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length + 3) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/[\s,;:.]*$/, "") + "…";
  }
  return lines;
}

function findFolder(index: number): string | null {
  const prefix = String(index).padStart(2, "0") + "-";
  const d = fs.readdirSync(OUT_ROOT, { withFileTypes: true }).find((x) => x.isDirectory() && x.name.startsWith(prefix));
  return d ? path.join(OUT_ROOT, d.name) : null;
}

async function pageCount(pdfPath: string): Promise<number> {
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath), { ignoreEncryption: true });
  return doc.getPageCount();
}

function backup(folder: string) {
  const dest = path.join(BACKUP_ROOT, path.basename(folder));
  if (fs.existsSync(dest)) return; // keep the FIRST backup only
  fs.mkdirSync(dest, { recursive: true });
  const copy = (rel: string) => {
    const p = path.join(folder, rel);
    if (!fs.existsSync(p)) return;
    const to = path.join(dest, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(p, to);
  };
  copy("UPLOAD-2-COVER.jpg");
  copy("UPLOAD-1-MANUSCRIPT.epub");
  copy("ebook/cover-front-kdp.jpg");
  copy("ebook/cover-front-300dpi.jpg");
  copy("ebook/COVER-DIMENSIONS.txt");
  for (const f of fs.existsSync(path.join(folder, "ebook")) ? fs.readdirSync(path.join(folder, "ebook")) : []) {
    if (f.endsWith(".epub")) copy(path.join("ebook", f));
  }
  for (const f of fs.existsSync(path.join(folder, "paperback")) ? fs.readdirSync(path.join(folder, "paperback")) : []) {
    if (/^cover-/.test(f)) copy(path.join("paperback", f));
  }
}

/** Soft, dark wash taken from the cover art — used behind back cover + spine. */
async function washBackground(artFront: Buffer, W: number, H: number): Promise<Buffer> {
  return sharp(artFront)
    .resize(W, H, { fit: "cover", position: "centre" })
    .blur(70)
    .modulate({ brightness: 0.42, saturation: 0.9 })
    .png()
    .toBuffer();
}

type WrapLayout = {
  W: number;
  H: number;
  backX: number;
  backW: number;
  spineX: number;
  spineW: number;
  frontX: number;
  frontPng: Buffer;
  /** safe text box on the back cover (px) */
  textX0: number;
  textX1: number;
  textTop: number;
  /** keep clear: bottom-right barcode zone height from the bottom (px) */
  barcodeClearBottom: number;
  kind: "paperback" | "hardcover";
};

async function composeWrap(
  L: WrapLayout,
  art: { front: Buffer },
  meta: { title: string; author: string; blurb: string },
): Promise<Buffer> {
  const bg = await washBackground(art.front, L.W, L.H);

  const textW = L.textX1 - L.textX0;
  const titleLines = wrapText(truncate(meta.title.replace(/:.*$/, ""), 80), 22, 3);
  const blurbLines = wrapText(meta.blurb, 58, 13);
  const titleSize = 92;
  const blurbSize = 44;
  let y = L.textTop + titleSize;
  let svg = `<svg width="${L.W}" height="${L.H}" xmlns="http://www.w3.org/2000/svg">`;
  const cx = (L.textX0 + L.textX1) / 2;
  for (const t of titleLines) {
    svg += `<text x="${cx}" y="${y}" font-size="${titleSize}" fill="#f4efe6" font-family="Georgia, serif" text-anchor="middle" font-weight="bold">${esc(t)}</text>`;
    y += titleSize + 14;
  }
  y += 40;
  svg += `<rect x="${cx - 160}" y="${y - 22}" width="320" height="3" fill="#f4efe6" fill-opacity="0.55"/>`;
  y += 70;
  for (const line of blurbLines) {
    svg += `<text x="${L.textX0}" y="${y}" font-size="${blurbSize}" fill="#e9e4da" font-family="Georgia, serif">${esc(line)}</text>`;
    y += blurbSize + 20;
  }
  svg += `<text x="${cx}" y="${L.H - L.barcodeClearBottom - 70}" font-size="46" fill="#cfc9bd" font-family="Georgia, serif" text-anchor="middle" font-style="italic">${esc(meta.author)}</text>`;

  // Spine: darker band + title (top→bottom, US convention)
  const spineFont = Math.max(22, Math.min(54, Math.floor(L.spineW * 0.42)));
  const spineTitle = truncate(meta.title.replace(/:.*$/, ""), 44);
  const spCx = L.spineX + L.spineW / 2;
  const spCy = L.H / 2;
  svg += `<rect x="${L.spineX}" y="0" width="${L.spineW}" height="${L.H}" fill="#000" fill-opacity="0.38"/>`;
  svg += `<text x="${spCx}" y="${spCy}" font-size="${spineFont}" fill="#f4efe6" font-family="Georgia, serif" text-anchor="middle" dominant-baseline="middle" transform="rotate(90 ${spCx} ${spCy})">${esc(spineTitle)}</text>`;
  svg += `</svg>`;

  const composed = await sharp(bg)
    .composite([
      { input: L.frontPng, left: L.frontX, top: 0 },
      { input: Buffer.from(svg), left: 0, top: 0 },
    ])
    .removeAlpha()
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
  return composed;
}

async function jpgToPdf(jpg: Buffer, widthIn: number, heightIn: number): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([widthIn * 72, heightIn * 72]);
  const img = await pdf.embedJpg(jpg);
  page.drawImage(img, { x: 0, y: 0, width: widthIn * 72, height: heightIn * 72 });
  return Buffer.from(await pdf.save());
}

async function replaceEpubCover(epubPath: string, coverJpg: Buffer): Promise<boolean> {
  if (!fs.existsSync(epubPath)) return false;
  const zip = await JSZip.loadAsync(fs.readFileSync(epubPath));
  const name = Object.keys(zip.files).find((n) => /(^|\/)images\/cover\.(jpe?g|png)$/i.test(n));
  if (!name) return false;
  zip.file(name, coverJpg);
  const out = await writeDistributionEpubZip(zip);
  fs.writeFileSync(epubPath, out);
  return true;
}

function cleanBlurb(raw: string): string {
  const t = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/---QUALITY_DEFERRAL---[\s\S]*$/, "")
    .replace(/[*_#>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return truncate(t, 620);
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  let only = onlyArg ? new Set(onlyArg.split("=")[1].split(",").map(Number)) : null;
  fs.mkdirSync(BACKUP_ROOT, { recursive: true });

  // Exact KDP widths: tmp/kdp-upload-now/KDP-EXACT-COVER-SIZES.csv  (index,title,paperback_width_in)
  // `--exact-only` rebuilds just the rows that have a width filled in.
  const exactWidths = new Map<number, number>();
  const sizesCsv = path.join(OUT_ROOT, "KDP-EXACT-COVER-SIZES.csv");
  if (fs.existsSync(sizesCsv)) {
    for (const line of fs.readFileSync(sizesCsv, "utf8").split(/\r?\n/).slice(1)) {
      const cols = line.split(",");
      const idx = Number(cols[0]);
      const w = parseFloat(cols[cols.length - 1]);
      if (idx && w > 12.3 && w < 20) exactWidths.set(idx, w);
    }
  }
  if (process.argv.includes("--exact-only")) only = new Set(exactWidths.keys());
  console.log(`Exact KDP widths on file: ${exactWidths.size}`);

  const report: string[] = [];
  let ok = 0;
  for (let n = 1; n <= ITEMS.length; n++) {
    if (only && !only.has(n)) continue;
    const item = ITEMS[n - 1];
    const folder = findFolder(n);
    if (!folder) {
      console.log(`[${n}] missing folder`);
      continue;
    }
    const t0 = Date.now();
    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    if (!draft) {
      console.log(`[${n}] no draft ${item.draftId}`);
      continue;
    }
    const title = draft.title || item.title;
    const ebookDir = path.join(folder, "ebook");
    const paperDir = path.join(folder, "paperback");
    const hardDir = path.join(folder, "hardcover");
    for (const d of [ebookDir, paperDir, hardDir]) fs.mkdirSync(d, { recursive: true });

    // TRUE source: prefer saved original, else the stored cover (never a derived KDP jpg)
    const origPath = path.join(ebookDir, "cover-front-original.png");
    let source: Buffer | null = fs.existsSync(origPath) ? fs.readFileSync(origPath) : null;
    if (!source) {
      const local = path.join(process.cwd(), "tmp", "cover-sources", `${String(n).padStart(2, "0")}-cover.png`);
      source = fs.existsSync(local) ? fs.readFileSync(local) : await loadCoverBuffer(draft.coverUrl || draft.backgroundUrl);
    }
    if (!source) {
      console.log(`[${n}] no source cover`);
      continue;
    }

    backup(folder);

    const rect = KDP_ART_RECTS[item.draftId];
    const set: CoverArtSet = await buildCoverArtSet(source, {
      fullBleed: rect === null || rect === undefined,
      manualRect: rect ? { left: rect[0], top: rect[1], width: rect[2] - rect[0], height: rect[3] - rect[1] } : undefined,
      maxSideCrop: KDP_CROP_LIMIT_BY_DRAFT[item.draftId],
    });

    // ---- Ebook
    fs.writeFileSync(origPath, source);
    fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), set.ebookJpg);
    fs.writeFileSync(path.join(ebookDir, "cover-front-300dpi.jpg"), set.paperFront300Jpg);
    fs.writeFileSync(path.join(folder, "UPLOAD-2-COVER.jpg"), set.ebookJpg);
    let epubs = 0;
    for (const f of fs.readdirSync(ebookDir)) {
      if (f.endsWith(".epub") && (await replaceEpubCover(path.join(ebookDir, f), set.ebookJpg))) epubs++;
    }
    if (await replaceEpubCover(path.join(folder, "UPLOAD-1-MANUSCRIPT.epub"), set.ebookJpg)) epubs++;
    fs.writeFileSync(
      path.join(ebookDir, "COVER-DIMENSIONS.txt"),
      [
        "EBOOK COVER (rebuilt from true art — no frame, no bars)",
        "=======================================================",
        ...set.notes,
        "",
        "Upload: cover-front-kdp.jpg  — 1600 x 2560 px, JPEG, FRONT ONLY (KDP ideal 1.6:1)",
        "Same image is embedded inside the EPUB as OEBPS/images/cover.jpg (no HTML cover page).",
        "Original untouched source kept as cover-front-original.png.",
        "",
      ].join("\n"),
      "utf8",
    );

    // ---- Page count -> spine
    const interior = path.join(paperDir, "interior.pdf");
    const hasInterior = fs.existsSync(interior);
    const wordCount = (draft.content || "").trim().split(/\s+/).filter(Boolean).length;
    // No interior.pdf yet (kids pack): ~156 words per KDP page (measured on The Ember Bond).
    // Kids pack: measured 126 words/KDP page on Captain Whiskers (KDP said 13.445" = ~531 pp for 66,892 words).
    const localPages = hasInterior ? await pageCount(interior) : Math.round(wordCount / (KIDS ? 126 : 156));
    // EXACT width from KDP (copied from its error / cover calculator) beats any estimate.
    const forcedW = exactWidths.get(n);
    const kdpPages = forcedW
      ? Math.round((forcedW - (BLEED_IN * 2 + TRIM_W_IN * 2)) / SPINE_PER_PAGE_IN)
      : hasInterior
        ? Math.round(localPages * KDP_PAGE_SCALE)
        : localPages;
    const blurbFile = path.join(folder, "DESCRIPTION-ONLY.txt");
    const blurb = cleanBlurb(fs.existsSync(blurbFile) ? fs.readFileSync(blurbFile, "utf8") : draft.description || "");

    // ---- Paperback wrap (6x9, 0.125" bleed)
    {
      const widthIn = forcedW ? r3(forcedW) : r3(BLEED_IN * 2 + TRIM_W_IN * 2 + kdpPages * SPINE_PER_PAGE_IN);
      const spineIn = widthIn - (BLEED_IN * 2 + TRIM_W_IN * 2);
      const heightIn = r3(TRIM_H_IN + BLEED_IN * 2);
      const bleed = inPx(BLEED_IN);
      const trimW = inPx(TRIM_W_IN);
      const spinePx = Math.max(8, inPx(spineIn));
      const frontMeta = await sharp(set.paperFrontBleedPng).metadata();
      const W = bleed + trimW + spinePx + (frontMeta.width || trimW + bleed);
      const H = frontMeta.height || inPx(heightIn);
      const jpg = await composeWrap(
        {
          W,
          H,
          backX: 0,
          backW: bleed + trimW,
          spineX: bleed + trimW,
          spineW: spinePx,
          frontX: bleed + trimW + spinePx,
          frontPng: set.paperFrontBleedPng,
          textX0: bleed + inPx(0.6),
          textX1: bleed + trimW - inPx(0.6),
          textTop: bleed + inPx(0.7),
          barcodeClearBottom: bleed + inPx(1.5),
          kind: "paperback",
        },
        { front: set.paperFront300Jpg },
        { title, author: "EbookGamez", blurb },
      );
      const pdf = await jpgToPdf(jpg, widthIn, heightIn);
      fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), set.paperFront300Jpg);
      fs.writeFileSync(path.join(paperDir, "cover-wrap-print-ready.pdf"), pdf);
      fs.writeFileSync(
        path.join(paperDir, "cover-wrap-PREVIEW.jpg"),
        await sharp(jpg).resize({ width: 1800 }).jpeg({ quality: 82 }).toBuffer(),
      );
      // stale wraps with the old framed art would be confusing — park them
      const old = path.join(paperDir, "_old-framed-wraps");
      for (const f of fs.readdirSync(paperDir)) {
        if (/^cover-wrap-\d/.test(f)) {
          fs.mkdirSync(old, { recursive: true });
          fs.renameSync(path.join(paperDir, f), path.join(old, f));
        }
      }
      fs.writeFileSync(
        path.join(paperDir, "COVER-WRAP-NOTES.txt"),
        [
          "PAPERBACK COVER (rebuilt from true art — no frame)",
          "=================================================",
          `Trim: 6" x 9", white paper, 0.125" bleed, 300 DPI`,
          `Cover file size: ${widthIn} x ${heightIn} inches`,
          forcedW
            ? `Spine: ${r3(spineIn)}" — EXACT size taken from KDP (${widthIn} x ${heightIn} in)`
            : `Spine ESTIMATE: ${r3(spineIn)}" (guess from ${kdpPages} pages) — KDP may demand a different width; see KDP-EXACT-COVER-SIZES.csv`,
          "",
          'KDP: choose "Upload a cover you already have (print-ready PDF only)"',
          "Upload: cover-wrap-print-ready.pdf   |   Barcode: leave UNCHECKED (Amazon adds it)",
          "",
          "If KDP shows a different cover size after you upload the interior, copy the exact",
          "inches it asks for and run:  fix-kdp-wrap-exact.ts --index=" + n + " --width=<W> --height=<H>",
          "Alternative: KDP Cover Creator with cover-front-300dpi.jpg (front only).",
          "",
        ].join("\n"),
        "utf8",
      );
    }

    // ---- Hardcover wrap (case laminate, 6x9)
    {
      const H6 = HARDCOVER_6X9;
      const spineIn = kdpPages * SPINE_PER_PAGE_IN + H6.spineExtra;
      const widthIn = r3(2 * H6.wrap + 2 * H6.boardW + spineIn);
      const heightIn = r3(2 * H6.wrap + H6.boardH);
      const wrap = inPx(H6.wrap);
      const boardW = inPx(H6.boardW);
      const spinePx = Math.max(10, inPx(spineIn));
      const frontMeta = await sharp(set.hardFrontPng).metadata();
      const W = wrap + boardW + spinePx + (frontMeta.width || boardW + wrap);
      const H = frontMeta.height || inPx(heightIn);
      const hinge = inPx(H6.hinge);
      const jpg = await composeWrap(
        {
          W,
          H,
          backX: 0,
          backW: wrap + boardW,
          spineX: wrap + boardW,
          spineW: spinePx,
          frontX: wrap + boardW + spinePx,
          frontPng: set.hardFrontPng,
          textX0: wrap + inPx(0.55),
          textX1: wrap + boardW - hinge - inPx(0.25),
          textTop: wrap + inPx(0.75),
          barcodeClearBottom: wrap + inPx(1.6),
          kind: "hardcover",
        },
        { front: set.paperFront300Jpg },
        { title, author: "EbookGamez", blurb },
      );
      const pdf = await jpgToPdf(jpg, widthIn, heightIn);
      fs.writeFileSync(path.join(hardDir, "cover-wrap-hardcover-print-ready.pdf"), pdf);
      fs.writeFileSync(
        path.join(hardDir, "cover-wrap-PREVIEW.jpg"),
        await sharp(jpg).resize({ width: 1800 }).jpeg({ quality: 82 }).toBuffer(),
      );
      const boardJpg = await sharp(set.hardFrontPng)
        .extract({ left: 0, top: wrap, width: boardW, height: inPx(H6.boardH) })
        .jpeg({ quality: 93, mozjpeg: true })
        .toBuffer();
      fs.writeFileSync(path.join(hardDir, "cover-front-board-300dpi.jpg"), boardJpg);
      fs.writeFileSync(
        path.join(hardDir, "COVER-WRAP-NOTES.txt"),
        [
          "HARDCOVER COVER (case laminate, 6x9) — rebuilt from true art, no frame",
          "====================================================================",
          `Cover file size: ${widthIn} x ${heightIn} inches  (wrap 0.591" on every edge)`,
          `Board: ${H6.boardW}" x ${H6.boardH}"   Hinge: ${H6.hinge}" (no text)   Spine: ${r3(spineIn)}"`,
          `Spine = pages x 0.002252 + 0.189" ; estimate uses ${kdpPages} KDP-scaled pages (local ${localPages})`,
          "Hardcover needs 75-550 pages. Interior: reuse ../paperback/interior.pdf (same 6x9).",
          "",
          'KDP: Hardcover -> "Upload a cover you already have (print-ready PDF only)"',
          "Upload: cover-wrap-hardcover-print-ready.pdf   |   Barcode: leave UNCHECKED",
          "Always confirm the exact size in KDP's cover calculator after the interior is uploaded.",
          "",
        ].join("\n"),
        "utf8",
      );
    }

    ok++;
    const msg = `[${n}] ${title.slice(0, 44)} | ${set.notes[0]} | epub covers replaced: ${epubs} | ${((Date.now() - t0) / 1000).toFixed(0)}s`;
    console.log(msg);
    report.push(msg);
  }

  fs.writeFileSync(
    path.join(OUT_ROOT, "COVER-FIX-REPORT.txt"),
    [
      "COVER REBUILD — ALL THREE FORMATS",
      "=================================",
      "Root cause: stored covers are framed-poster mockups (art inside black frame + matte on a wall).",
      "Old export centre-cropped that square -> kept the frame and cut the title.",
      "Fix: the real art is extracted first, then fitted to each format; extra canvas is blended, never a flat bar.",
      "",
      ...report,
      "",
      "Old files backed up to tmp/_cover-backup-before-border-fix/",
      "",
    ].join("\n"),
    "utf8",
  );
  console.log(`\nDone ${ok}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
