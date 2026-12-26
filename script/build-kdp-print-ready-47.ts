/**
 * Build KDP 6x9 print-ready interiors and exact-sized Paperback + Hardcover full-wrap cover PDFs
 * for all 47 books in:
 *   - tmp/kdp-holiday-upload-now (3)
 *   - tmp/kdp-kids-upload-now    (4)
 *   - tmp/kdp-money-priority     (40)
 *
 * Non-destructive: writes into each book's `print-ready/` subfolder without overwriting
 * any existing files in `paperback/`, `hardcover/`, or root.
 *
 * Usage:
 *   npx tsx script/build-kdp-print-ready-47.ts
 *   npx tsx script/build-kdp-print-ready-47.ts --only=01-a-snowy-christmas-wish,01-captain-whiskers-and-the-pirate-moon
 */
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import sharp from "sharp";
import puppeteer, { type Browser } from "puppeteer";
import { PDFDocument, rgb } from "pdf-lib";

// `--groups=kdp-upload-now,kdp-money-priority` picks other tmp/ packs (used by refresh-renamed-kdp-packets.ts).
const groupsArg = process.argv.find((a) => a.startsWith("--groups="));
const GROUPS: string[] = groupsArg
  ? groupsArg.slice("--groups=".length).split(",").map((g) => `tmp/${g.trim().replace(/^tmp\//, "")}`)
  : ["tmp/kdp-holiday-upload-now", "tmp/kdp-kids-upload-now", "tmp/kdp-money-priority"];

const DPI = 300;
const TRIM_W_IN = 6.0;
const TRIM_H_IN = 9.0;
const PB_BLEED_IN = 0.125;
const SPINE_PER_PAGE_WHITE_IN = 0.002252; // KDP white paper, B&W interior

const PB_MIN_PAGES = 24;
const PB_MAX_PAGES = 828;
const PB_MIN_SPINE_TEXT_PAGES = 80;

const HC_MIN_PAGES = 75;
const HC_MAX_PAGES = 550;
// KDP 6x9 case laminate hardcover dimensions (5mm board width overhang, 6mm height, 15mm wrap, 10mm hinge, 4.8mm spine extra)
const HC_6X9 = {
  boardW: 6.197,
  boardH: 9.236,
  wrap: 0.591,
  hinge: 0.394,
  spineExtra: 0.189,
  heightIn: 10.417,
} as const;

const inPx = (inches: number) => Math.round(inches * DPI);
const r3 = (n: number) => Number(n.toFixed(3));

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function truncate(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + "…";
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = next;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines) {
    const joined = lines.join(" ");
    if (words.join(" ").length > joined.length + 3) {
      lines[maxLines - 1] = lines[maxLines - 1].replace(/[\s,;:.—-]+$/, "") + "…";
    }
  }
  return lines;
}

type BookMeta = {
  title: string;
  subtitle: string;
  author: string;
  description: string;
};

function parsePasteSheet(pastePath: string, fallbackSlug: string): BookMeta {
  const raw = fs.existsSync(pastePath) ? fs.readFileSync(pastePath, "utf8") : "";
  const getField = (label: string) => {
    const m = raw.match(new RegExp(`^${label}:\\s*(.+)$`, "m"));
    return m ? m[1].trim() : "";
  };
  let title = getField("Title");
  if (!title) {
    const m = raw.match(/^KDP.*?—\s*(?:#\d+\s+)?(.+)$/m);
    title = m ? m[1].trim() : fallbackSlug;
  }
  let subtitle = getField("Subtitle");
  if (/^\(none\)$/i.test(subtitle) || subtitle === "-") subtitle = "";
  const author = "EbookGamez";
  const descMatch = raw.match(/--- DESCRIPTION[^\n]*---\n([\s\S]*?)(?:\n--- |\s*$)/);
  const description = descMatch
    ? descMatch[1]
        .replace(/\r/g, "")
        .replace(/\n+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
  return { title, subtitle, author, description };
}

function isRawPathCaption(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^\/?(uploads|objstore|public)\//i.test(t)) return true;
  if (/^https?:\/\//i.test(t)) return true;
  if (/\.(png|jpe?g|webp|gif)$/i.test(t) && !/\s/.test(t)) return true;
  return false;
}

function mimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}

async function extractEpubBodyHtml(epubPath: string, meta: BookMeta): Promise<{ html: string; chapterCount: number; imageCount: number }> {
  const zip = await JSZip.loadAsync(fs.readFileSync(epubPath));

  // Resolve spine order from content.opf when present
  let chapterEntries: string[] = [];
  const opfEntry = Object.keys(zip.files).find((k) => k.endsWith("content.opf"));
  if (opfEntry) {
    const opfXml = await zip.files[opfEntry].async("string");
    const opfDir = path.posix.dirname(opfEntry);
    const idToHref = new Map<string, string>();
    for (const m of opfXml.matchAll(/<item\b[^>]*id="([^"]+)"[^>]*href="([^"]+)"[^>]*>/g)) {
      idToHref.set(m[1], m[2]);
    }
    for (const m of opfXml.matchAll(/<item\b[^>]*href="([^"]+)"[^>]*id="([^"]+)"[^>]*>/g)) {
      if (!idToHref.has(m[2])) idToHref.set(m[2], m[1]);
    }
    for (const m of opfXml.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)) {
      const href = idToHref.get(m[1]);
      if (!href) continue;
      const full = opfDir === "." ? href : path.posix.normalize(path.posix.join(opfDir, href));
      if (!zip.files[full]) continue;
      const base = path.posix.basename(full).toLowerCase();
      if (base.includes("cover") || base === "nav.xhtml" || base === "toc.xhtml") continue;
      chapterEntries.push(full);
    }
  }
  if (chapterEntries.length === 0) {
    chapterEntries = Object.keys(zip.files)
      .filter((k) => k.endsWith(".xhtml") && k.includes("chapters/"))
      .sort();
  }

  const imageCache = new Map<string, string>();
  let embeddedImages = 0;

  async function resolveImgDataUri(chapPath: string, src: string): Promise<string | null> {
    if (src.startsWith("data:")) return src;
    const chapDir = path.posix.dirname(chapPath);
    const resolved = path.posix.normalize(path.posix.join(chapDir, src));
    if (imageCache.has(resolved)) return imageCache.get(resolved)!;
    const entry = zip.files[resolved];
    if (!entry) return null;
    const buf = await entry.async("nodebuffer");
    const uri = `data:${mimeFromExt(resolved)};base64,${buf.toString("base64")}`;
    imageCache.set(resolved, uri);
    return uri;
  }

  const sections: string[] = [];
  const normTitle = meta.title.toLowerCase().replace(/[^a-z0-9]+/g, "");

  for (let idx = 0; idx < chapterEntries.length; idx++) {
    const chapPath = chapterEntries[idx];
    const rawXhtml = await zip.files[chapPath].async("string");
    const bodyMatch = rawXhtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    let body = bodyMatch ? bodyMatch[1].trim() : rawXhtml;

    // Skip bare title-page stub chapters (e.g. ch001 with only the book title and "* * *")
    if (idx === 0) {
      const plain = body
        .replace(/<[^>]+>/g, " ")
        .replace(/[*•·\s]+/g, " ")
        .trim();
      const plainNorm = plain.toLowerCase().replace(/[^a-z0-9]+/g, "");
      if (plainNorm === normTitle || plain.length < meta.title.length + 12) {
        continue;
      }
    }

    // Remove raw file-path captions under illustrations
    body = body.replace(/<p\s+class="caption"[^>]*>([\s\S]*?)<\/p>/gi, (full, inner) => {
      const textOnly = inner.replace(/<[^>]+>/g, "").trim();
      return isRawPathCaption(textOnly) ? "" : full;
    });

    // Inline images as base64 data URIs
    const imgMatches = [...body.matchAll(/<img\b([^>]*?)src="([^"]+)"([^>]*?)\/?>/gi)];
    for (const m of imgMatches) {
      const fullTag = m[0];
      const before = m[1];
      const src = m[2];
      const after = m[3];
      const dataUri = await resolveImgDataUri(chapPath, src);
      if (dataUri) {
        embeddedImages++;
        const cleanBefore = before.replace(/alt="[^"]*"/i, 'alt=""');
        const cleanAfter = after.replace(/alt="[^"]*"/i, 'alt=""');
        body = body.replace(fullTag, `<img${cleanBefore}src="${dataUri}"${cleanAfter} />`);
      } else {
        body = body.replace(fullTag, "");
      }
    }

    sections.push(`<div class="print-chapter">${body}</div>`);
  }

  const titlePageHtml = `
    <div class="front-title-page">
      <div class="front-title-inner">
        <h1 class="book-title">${escHtml(meta.title)}</h1>
        ${meta.subtitle ? `<p class="book-subtitle">${escHtml(meta.subtitle)}</p>` : ""}
        <div class="title-rule"></div>
        <p class="book-author">${escHtml(meta.author)}</p>
      </div>
      <div class="front-imprint">EbookGamez.com</div>
    </div>
    <div class="front-copyright-page">
      <div class="copyright-inner">
        <p class="cr-title">${escHtml(meta.title)}</p>
        ${meta.subtitle ? `<p class="cr-sub">${escHtml(meta.subtitle)}</p>` : ""}
        <p>Copyright © 2026 ${escHtml(meta.author)}. All rights reserved.</p>
        <p>Published by EbookGamez.com.</p>
        <p>No part of this publication may be reproduced, distributed, or transmitted in any form or by any means without the prior written permission of the publisher, except in the case of brief quotations used in reviews.</p>
        <p class="cr-edition">Printed in the United States of America.</p>
      </div>
    </div>
  `;

  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escHtml(meta.title)}</title>
<style>
  @page {
    size: 6in 9in;
    margin-top: 0.75in;
    margin-bottom: 0.75in;
  }
  @page :left {
    margin-left: 0.625in;
    margin-right: 0.875in;
  }
  @page :right {
    margin-left: 0.875in;
    margin-right: 0.625in;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: "DejaVu Serif", Georgia, "Times New Roman", serif;
    font-size: 10pt;
    line-height: 1.45;
    color: #111111;
    background: #ffffff;
  }
  .front-title-page {
    height: 7.4in;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
    text-align: center;
    break-after: page;
    page-break-after: always;
    padding-top: 1.8in;
    padding-bottom: 0.3in;
  }
  .front-title-inner {
    max-width: 4.2in;
  }
  .book-title {
    font-size: 22pt;
    line-height: 1.25;
    font-weight: bold;
    margin: 0 0 0.25in 0;
    letter-spacing: 0.01em;
    border: none;
    padding: 0;
    break-before: auto;
    page-break-before: auto;
  }
  .book-subtitle {
    font-size: 12pt;
    line-height: 1.4;
    font-style: italic;
    color: #333333;
    margin: 0 0 0.3in 0;
    text-indent: 0 !important;
    text-align: center;
  }
  .title-rule {
    width: 1.4in;
    height: 1pt;
    background: #444444;
    margin: 0.25in auto 0.3in auto;
  }
  .book-author {
    font-size: 13pt;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    margin: 0;
    text-indent: 0 !important;
    text-align: center;
  }
  .front-imprint {
    font-size: 9pt;
    letter-spacing: 0.06em;
    color: #444444;
  }
  .front-copyright-page {
    height: 7.4in;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    break-after: page;
    page-break-after: always;
    padding-bottom: 0.3in;
  }
  .copyright-inner p {
    font-size: 8.5pt;
    line-height: 1.5;
    color: #333333;
    margin: 0 0 0.14in 0;
    text-indent: 0 !important;
    text-align: left;
  }
  .copyright-inner .cr-title {
    font-weight: bold;
    color: #111111;
    margin-bottom: 0.04in;
  }
  .copyright-inner .cr-sub {
    font-style: italic;
    margin-bottom: 0.16in;
  }
  .copyright-inner .cr-edition {
    margin-top: 0.2in;
  }
  .print-chapter {
    break-before: page;
    page-break-before: always;
  }
  .chapter {
    margin: 0;
    padding: 0;
  }
  h1, h1.chapter-title {
    font-size: 15pt;
    line-height: 1.3;
    font-weight: bold;
    text-align: center;
    margin: 0.45in 0 0.28in 0;
    padding-bottom: 0.1in;
    border-bottom: 0.6pt solid #888888;
    break-inside: avoid;
    page-break-inside: avoid;
    break-after: avoid;
    page-break-after: avoid;
    break-before: auto;
    page-break-before: auto;
  }
  h2 {
    font-size: 12pt;
    line-height: 1.3;
    font-weight: bold;
    margin: 0.24in 0 0.1in 0;
    break-inside: avoid;
    page-break-inside: avoid;
    break-after: avoid;
    page-break-after: avoid;
  }
  h3 {
    font-size: 10.5pt;
    line-height: 1.35;
    font-weight: bold;
    font-style: italic;
    margin: 0.18in 0 0.08in 0;
    break-inside: avoid;
    page-break-inside: avoid;
    break-after: avoid;
    page-break-after: avoid;
  }
  p {
    margin: 0 0 0.04in 0;
    text-indent: 0.24in;
    text-align: justify;
    hyphens: auto;
    orphans: 3;
    widows: 3;
  }
  h1 + p, h2 + p, h3 + p, .scene-break + p, .illustration + p, p.no-indent, li p {
    text-indent: 0;
  }
  p.scene-break {
    text-align: center;
    text-indent: 0;
    margin: 0.22in 0;
    letter-spacing: 0.35em;
    color: #333333;
  }
  ul, ol {
    margin: 0.1in 0 0.14in 0;
    padding-left: 0.28in;
  }
  li {
    margin-bottom: 0.06in;
    text-align: left;
  }
  blockquote {
    margin: 0.14in 0.25in;
    padding-left: 0.14in;
    border-left: 1.5pt solid #888888;
    font-style: italic;
  }
  blockquote p {
    text-indent: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 0.16in 0;
    font-size: 9pt;
    break-inside: avoid;
  }
  th, td {
    border: 0.5pt solid #888888;
    padding: 4pt 6pt;
    text-align: left;
    vertical-align: top;
  }
  th {
    background: #f0f0f0;
    font-weight: bold;
  }
  .illustration {
    text-align: center;
    margin: 0.2in auto;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .illustration img {
    display: block;
    margin: 0 auto;
    max-width: 100%;
    max-height: 5.1in;
    width: auto;
    height: auto;
    object-fit: contain;
  }
  p.caption {
    font-size: 8.5pt;
    font-style: italic;
    color: #444444;
    text-align: center;
    text-indent: 0;
    margin: 0.08in auto 0 auto;
    max-width: 4.1in;
  }
  hr {
    border: none;
    border-top: 0.6pt solid #999999;
    margin: 0.2in auto;
    width: 40%;
  }
  code, pre {
    font-family: "DejaVu Sans Mono", monospace;
    font-size: 8.5pt;
  }
  pre {
    white-space: pre-wrap;
    background: #f6f6f6;
    padding: 8pt;
    border: 0.5pt solid #cccccc;
  }
</style>
</head>
<body>
${titlePageHtml}
${sections.join("\n")}
</body>
</html>`;

  return { html: fullHtml, chapterCount: sections.length, imageCount: embeddedImages };
}

async function renderInteriorPdf(
  browser: Browser,
  html: string,
  outPath: string,
): Promise<{ pageCount: number; widthPt: number; heightPt: number }> {
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "load", timeout: 120_000 });
    const rawPdf = await page.pdf({
      width: "6in",
      height: "9in",
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="width:100%;text-align:center;font-family:\'DejaVu Serif\',serif;font-size:9pt;color:#333333;padding-bottom:0.22in;"><span class="pageNumber"></span></div>',
      timeout: 180_000,
    });

    const pdfDoc = await PDFDocument.load(rawPdf);

    // Mask footer page numbers on Title Page (page 1) and Copyright Page (page 2) without adding unembedded fonts
    const pages = pdfDoc.getPages();
    for (let i = 0; i < Math.min(2, pages.length); i++) {
      const p = pages[i];
      const { width } = p.getSize();
      p.drawRectangle({
        x: 0,
        y: 0,
        width,
        height: 0.6 * 72,
        color: rgb(1, 1, 1),
      });
    }

    // Pad to even page count so KDP's printed page count equals our exact PDF page count
    if (pdfDoc.getPageCount() % 2 === 1) {
      pdfDoc.addPage([TRIM_W_IN * 72, TRIM_H_IN * 72]);
    }

    const finalPages = pdfDoc.getPageCount();
    const { width, height } = pdfDoc.getPage(0).getSize();
    const saved = await pdfDoc.save();
    fs.writeFileSync(outPath, saved);
    return { pageCount: finalPages, widthPt: Math.round(width * 100) / 100, heightPt: Math.round(height * 100) / 100 };
  } finally {
    await page.close();
  }
}

/**
 * Extend a front cover image outward on top, right, and bottom by clamping/copying
 * the outermost edge pixels so 100% of the approved front artwork stays intact with zero
 * cropping and zero mirrored title letters in the bleed/wrap area.
 */
async function extendFrontWithBleed(
  frontBuf: Buffer,
  targetVisibleW: number,
  targetVisibleH: number,
  bleedPx: number,
): Promise<Buffer> {
  const visible = await sharp(frontBuf)
    .rotate()
    .resize(targetVisibleW, targetVisibleH, { fit: "cover", position: "centre" })
    .png()
    .toBuffer();

  // Clamp the outermost border pixel color cleanly into top, right, and bottom bleed/wrap zones
  const extended = await sharp(visible)
    .extend({
      top: bleedPx,
      bottom: bleedPx,
      right: bleedPx,
      left: 0,
      extendWith: "copy",
    })
    .png()
    .toBuffer();

  const softened = await sharp(extended).blur(8).png().toBuffer();

  return sharp(softened)
    .composite([{ input: visible, left: 0, top: bleedPx }])
    .png()
    .toBuffer();
}

async function washBackground(frontBuf: Buffer, W: number, H: number): Promise<Buffer> {
  return sharp(frontBuf)
    .rotate()
    .resize(W, H, { fit: "cover", position: "centre" })
    .blur(65)
    .modulate({ brightness: 0.38, saturation: 0.9 })
    .png()
    .toBuffer();
}

async function buildWrapPdf(opts: {
  kind: "paperback" | "hardcover";
  frontBuf: Buffer;
  meta: BookMeta;
  pageCount: number;
  widthIn: number;
  heightIn: number;
  spineIn: number;
  outPath: string;
}): Promise<void> {
  const W = inPx(opts.widthIn);
  const H = inPx(opts.heightIn);
  const isHard = opts.kind === "hardcover";

  const edgePx = isHard ? inPx(HC_6X9.wrap) : inPx(PB_BLEED_IN);
  const panelW = isHard ? inPx(HC_6X9.boardW) : inPx(TRIM_W_IN);
  const panelH = H - edgePx * 2;
  const spinePx = Math.max(8, W - edgePx * 2 - panelW * 2);
  const spineX = edgePx + panelW;
  const frontX = spineX + spinePx;

  const frontWithBleed = await extendFrontWithBleed(opts.frontBuf, panelW, panelH, edgePx);
  const bg = await washBackground(opts.frontBuf, W, H);

  // Safe text box on back cover (keeps clear of outside bleed/wrap, spine/hinge, and bottom-right barcode)
  const hingePx = isHard ? inPx(HC_6X9.hinge) : inPx(0.25);
  const textX0 = edgePx + inPx(isHard ? 0.65 : 0.55);
  const textX1 = edgePx + panelW - hingePx - inPx(0.25);
  const textTop = edgePx + inPx(isHard ? 0.85 : 0.75);
  const barcodeClearBottom = edgePx + inPx(1.85);
  const cx = (textX0 + textX1) / 2;

  const shortTitle = truncate(opts.meta.title.replace(/:.*$/, ""), 72);
  const titleLines = wrapLines(shortTitle, 22, 3);
  const blurbText = opts.meta.description || `A publication from ${opts.meta.author}.`;
  const blurbLines = wrapLines(blurbText, 50, 12);

  const titleSize = 84;
  const blurbSize = 42;
  let y = textTop + titleSize;

  let svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">`;
  for (const t of titleLines) {
    svg += `<text x="${cx}" y="${y}" font-size="${titleSize}" fill="#f4efe6" font-family="DejaVu Serif, Georgia, serif" text-anchor="middle" font-weight="bold">${escHtml(t)}</text>`;
    y += titleSize + 18;
  }
  y += 28;
  svg += `<rect x="${cx - 150}" y="${y - 16}" width="300" height="3" fill="#f4efe6" fill-opacity="0.55"/>`;
  y += 66;
  const maxBlurbBottom = H - barcodeClearBottom - 110;
  for (const line of blurbLines) {
    if (y > maxBlurbBottom) break;
    svg += `<text x="${textX0}" y="${y}" font-size="${blurbSize}" fill="#ebe6dc" font-family="DejaVu Serif, Georgia, serif">${escHtml(line)}</text>`;
    y += blurbSize + 20;
  }
  svg += `<text x="${cx}" y="${H - barcodeClearBottom - 40}" font-size="44" fill="#d3cdc1" font-family="DejaVu Serif, Georgia, serif" text-anchor="middle" font-style="italic">${escHtml(opts.meta.author)}</text>`;

  // Spine band + vertical title (only if allowed by KDP: >= 80 pages for paperback; hardcover min is 75 pages)
  svg += `<rect x="${spineX}" y="0" width="${spinePx}" height="${H}" fill="#000000" fill-opacity="0.38"/>`;
  const allowSpineText = isHard ? opts.pageCount >= HC_MIN_PAGES : opts.pageCount >= PB_MIN_SPINE_TEXT_PAGES;
  if (allowSpineText && spinePx >= 36) {
    // Keep spine text comfortably inside spine folds (at least 0.0625" = ~19px each side)
    const usableSpine = Math.max(18, spinePx - 44);
    const spineFont = Math.max(20, Math.min(50, Math.floor(usableSpine * 0.65)));
    const spineTitle = truncate(opts.meta.title.replace(/:.*$/, ""), 42);
    const spCx = spineX + spinePx / 2;
    const spCy = H / 2;
    svg += `<text x="${spCx}" y="${spCy}" font-size="${spineFont}" fill="#f4efe6" font-family="DejaVu Serif, Georgia, serif" text-anchor="middle" dominant-baseline="middle" transform="rotate(90 ${spCx} ${spCy})">${escHtml(spineTitle)}</text>`;
  }
  svg += `</svg>`;

  const composedJpg = await sharp(bg)
    .composite([
      { input: frontWithBleed, left: frontX, top: 0 },
      { input: Buffer.from(svg), left: 0, top: 0 },
    ])
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([opts.widthIn * 72, opts.heightIn * 72]);
  const img = await pdf.embedJpg(composedJpg);
  page.drawImage(img, { x: 0, y: 0, width: opts.widthIn * 72, height: opts.heightIn * 72 });
  fs.writeFileSync(opts.outPath, await pdf.save());
}

type ManifestRow = {
  group: string;
  folder: string;
  title: string;
  chapters: number;
  images: number;
  pageCount: number;
  interiorSize: string;
  pbEligible: boolean;
  pbWrapSize: string;
  hcEligible: boolean;
  hcWrapSize: string;
  notes: string;
};

function findChromium(): string | undefined {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    "/nix/store/zi4f80l169xlmivz8vja8wlphq74qqk0-chromium-125.0.6422.141/bin/chromium",
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlySet = onlyArg
    ? new Set(
        onlyArg
          .slice("--only=".length)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      )
    : null;

  const execPath = findChromium();
  const browser = await puppeteer.launch({
    executablePath: execPath,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
  });

  const allRows: ManifestRow[] = [];
  const concurrency = 3;
  try {
    for (const group of GROUPS) {
      const folders = fs
        .readdirSync(group, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .filter((name) => !onlySet || onlySet.has(name));

      const groupRows: (ManifestRow | null)[] = new Array(folders.length).fill(null);
      let nextIdx = 0;

      async function worker() {
        while (nextIdx < folders.length) {
          const idx = nextIdx++;
          const folderName = folders[idx];
          const dir = path.join(group, folderName);
          const epubPath = path.join(dir, "UPLOAD-1-MANUSCRIPT.epub");
          const pbFrontPath = path.join(dir, "UPLOAD-3-PAPERBACK-FRONT-ONLY.jpg");
          const hcFrontPath = path.join(dir, "UPLOAD-4-HARDCOVER-FRONT-ONLY.jpg");
          const pastePath = path.join(dir, "KDP-PASTE-ALL.txt");

          const t0 = Date.now();
          const meta = parsePasteSheet(pastePath, folderName);
          const outDir = path.join(dir, "print-ready");
          fs.mkdirSync(outDir, { recursive: true });

          if (!fs.existsSync(epubPath)) {
            console.error(`MISSING EPUB: ${dir}`);
            continue;
          }

          // 1. Render exact 6x9 interior PDF
          const { html, chapterCount, imageCount } = await extractEpubBodyHtml(epubPath, meta);
          const interiorPath = path.join(outDir, "KDP-INTERIOR-6x9.pdf");
          const interior = await renderInteriorPdf(browser, html, interiorPath);
          const pages = interior.pageCount;

          // 2. Paperback full-wrap cover PDF (exact spine from final interior page count)
          const pbEligible = pages >= PB_MIN_PAGES && pages <= PB_MAX_PAGES;
          const pbSpineIn = pages * SPINE_PER_PAGE_WHITE_IN;
          const pbWidthIn = r3(PB_BLEED_IN * 2 + TRIM_W_IN * 2 + pbSpineIn);
          const pbHeightIn = r3(TRIM_H_IN + PB_BLEED_IN * 2);
          const pbWrapPath = path.join(outDir, "KDP-PAPERBACK-WRAP.pdf");

          if (pbEligible && fs.existsSync(pbFrontPath)) {
            await buildWrapPdf({
              kind: "paperback",
              frontBuf: fs.readFileSync(pbFrontPath),
              meta,
              pageCount: pages,
              widthIn: pbWidthIn,
              heightIn: pbHeightIn,
              spineIn: pbSpineIn,
              outPath: pbWrapPath,
            });
          }

          // 3. Hardcover full-wrap cover PDF (only when eligible: 75-550 pages)
          const hcEligible = pages >= HC_MIN_PAGES && pages <= HC_MAX_PAGES;
          const hcSpineIn = pages * SPINE_PER_PAGE_WHITE_IN + HC_6X9.spineExtra;
          const hcWidthIn = r3(2 * HC_6X9.wrap + 2 * HC_6X9.boardW + hcSpineIn);
          const hcHeightIn = HC_6X9.heightIn;
          const hcWrapPath = path.join(outDir, "KDP-HARDCOVER-WRAP.pdf");
          const hcNotePath = path.join(outDir, "HARDCOVER-NOT-ELIGIBLE.txt");

          if (hcEligible && fs.existsSync(hcFrontPath)) {
            if (fs.existsSync(hcNotePath)) fs.unlinkSync(hcNotePath);
            await buildWrapPdf({
              kind: "hardcover",
              frontBuf: fs.readFileSync(hcFrontPath),
              meta,
              pageCount: pages,
              widthIn: hcWidthIn,
              heightIn: hcHeightIn,
              spineIn: hcSpineIn,
              outPath: hcWrapPath,
            });
          } else {
            if (fs.existsSync(hcWrapPath)) fs.unlinkSync(hcWrapPath);
            fs.writeFileSync(
              hcNotePath,
              [
                `HARDCOVER NOT ELIGIBLE ON KDP — ${meta.title}`,
                "================================================",
                `Final 6x9 interior page count: ${pages} pages`,
                `KDP 6x9 hardcover requirement: ${HC_MIN_PAGES} to ${HC_MAX_PAGES} pages (white paper, B&W).`,
                pages > HC_MAX_PAGES
                  ? `This book exceeds the ${HC_MAX_PAGES}-page KDP hardcover limit by ${pages - HC_MAX_PAGES} pages. Publish as Ebook + Paperback (paperback allows up to 828 pages).`
                  : `This book is under the ${HC_MIN_PAGES}-page KDP hardcover minimum. Publish as Ebook + Paperback.`,
                "",
              ].join("\n"),
              "utf8",
            );
          }

          // 4. Per-book print specs sheet
          const specLines = [
            `KDP PRINT-READY SPECS — ${meta.title}`,
            "======================================================",
            `Trim size:           6" x 9" (No Bleed)`,
            `Ink & Paper:         Black & White interior with White paper`,
            `Final page count:    ${pages} pages (even, exact PDF page count)`,
            `Chapters / Images:   ${chapterCount} sections, ${imageCount} embedded illustrations`,
            `Margins:             Top 0.75", Bottom 0.75", Inside (gutter) 0.875", Outside 0.625"`,
            "",
            "FILES IN THIS FOLDER (print-ready/):",
            `  1. KDP-INTERIOR-6x9.pdf      → Upload as Manuscript for BOTH Paperback & Hardcover`,
            pbEligible
              ? `  2. KDP-PAPERBACK-WRAP.pdf    → Upload as Paperback Cover (${pbWidthIn}" x ${pbHeightIn}", spine ${r3(pbSpineIn)}")`
              : `  2. PAPERBACK NOT ELIGIBLE    → Page count ${pages} outside KDP 24–828 range`,
            hcEligible
              ? `  3. KDP-HARDCOVER-WRAP.pdf    → Upload as Hardcover Cover (${hcWidthIn}" x ${hcHeightIn}", spine ${r3(hcSpineIn)}")`
              : `  3. HARDCOVER NOT ELIGIBLE    → Page count ${pages} outside KDP 75–550 range (see HARDCOVER-NOT-ELIGIBLE.txt)`,
            "",
            "KDP UPLOAD SETTINGS:",
            '  - Trim Size: 6" x 9"  |  Bleed Settings: No Bleed (PDF only)',
            '  - Paper: White paper, Black & white interior',
            '  - Cover: "Upload a cover you already have (print-ready PDF only)"',
            "  - Barcode checkbox: LEAVE UNCHECKED (Amazon places the ISBN barcode in the clear bottom-right zone)",
            "",
          ];
          fs.writeFileSync(path.join(outDir, "PRINT-SPECS.txt"), specLines.join("\n"), "utf8");

          const notes: string[] = [];
          if (!pbEligible) notes.push(`paperback out of range (${pages}p)`);
          if (!hcEligible) notes.push(`hardcover out of range (${pages}p; KDP limit 75-550)`);
          if (pages < PB_MIN_SPINE_TEXT_PAGES) notes.push("no spine text (<80p)");

          const row: ManifestRow = {
            group: path.basename(group),
            folder: folderName,
            title: meta.title,
            chapters: chapterCount,
            images: imageCount,
            pageCount: pages,
            interiorSize: `${interior.widthPt}x${interior.heightPt}pt`,
            pbEligible,
            pbWrapSize: pbEligible ? `${pbWidthIn}x${pbHeightIn}in` : "N/A",
            hcEligible,
            hcWrapSize: hcEligible ? `${hcWidthIn}x${hcHeightIn}in` : "N/A",
            notes: notes.join("; ") || "OK",
          };
          groupRows[idx] = row;
          const dt = ((Date.now() - t0) / 1000).toFixed(1);
          console.log(
            `[${row.group}/${folderName}] -> ${pages}p | PB=${row.pbWrapSize} | HC=${row.hcWrapSize} | imgs=${imageCount} (${dt}s)`,
          );
        }
      }

      await Promise.all(Array.from({ length: Math.min(concurrency, folders.length) }, () => worker()));
      const completed = groupRows.filter((r): r is ManifestRow => r !== null);
      allRows.push(...completed);

      if (!onlySet && completed.length > 0) {
        writeManifest(path.join(group, "PRINT-READY-MANIFEST.csv"), completed);
      }
    }

    if (!onlySet && allRows.length > 0) {
      writeManifest("tmp/KDP-PRINT-READY-MANIFEST.csv", allRows);
    }
  } finally {
    await browser.close();
  }
}

function csvCell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeManifest(dest: string, rows: ManifestRow[]) {
  const header = [
    "group",
    "folder",
    "title",
    "chapters",
    "images",
    "page_count",
    "interior_size",
    "paperback_ready",
    "paperback_wrap_size",
    "hardcover_ready",
    "hardcover_wrap_size",
    "notes",
  ].join(",");
  const lines = rows.map((r) =>
    [
      r.group,
      r.folder,
      r.title,
      r.chapters,
      r.images,
      r.pageCount,
      r.interiorSize,
      r.pbEligible,
      r.pbWrapSize,
      r.hcEligible,
      r.hcWrapSize,
      r.notes,
    ]
      .map(csvCell)
      .join(","),
  );
  fs.writeFileSync(dest, [header, ...lines].join("\n") + "\n", "utf8");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
