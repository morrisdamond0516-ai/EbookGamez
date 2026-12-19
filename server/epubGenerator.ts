/**
 * Distribution-quality EPUB 3 generator.
 * Produces files that meet Draft2Digital, Smashwords, and Amazon KDP
 * submission requirements — proper metadata, embedded cover, clean CSS,
 * EPUB 3 nav + EPUB 2 NCX fallback, valid XHTML chapters.
 */

import JSZip from "jszip";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { db } from "./storage";
import { draftEbooks, books } from "@shared/schema";
import { eq } from "drizzle-orm";
import { downloadBufferFromObjStore } from "./objectStorage";
import { loadCoverBuffer } from "./bookExportPack";
import { cleanCatalogDescription } from "@shared/catalogDescription";
import {
  ensurePictureBookStoreContent,
  isChildrensPictureBookContent,
} from "@shared/childrensBookProfiles";

/** "Chapter 3: Page 3 — Ah... Ah..." → picture-book story page. */
const PICTURE_PAGE_TITLE = /^(?:Chapter\s+\d+\s*:\s*)?Page\s+\d+\s*(?:[—–:\-]\s*)?/i;

// ─── Types ──────────────────────────────────────────────────────────────────

interface ParsedChapter {
  id: string;
  filename: string;
  title: string;
  xhtml: string;
}

/** Interior image to embed in OEBPS/images/ */
interface EpubImageAsset {
  /** Filename inside images/ e.g. illust-001.jpg */
  filename: string;
  buffer: Buffer;
  mediaType: "image/jpeg" | "image/png";
}

interface EpubMeta {
  uuid: string;
  title: string;
  author: string;
  description: string;
  publisher: string;
  language: string;
  genre: string;
  dateModified: string;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function slugify(s: string, idx: number): string {
  return `ch${String(idx).padStart(3, "0")}`;
}

/** Convert Markdown paragraph to valid XHTML. */
function paraToXhtml(text: string): string {
  const escaped = xmlEscape(text.trim());
  return escaped
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<em>$1</em>")
    .replace(/`(.*?)`/g, "<code>$1</code>");
}

/** Parse `[ILLUSTRATION: /path | caption]` → url + caption. */
function parseIllustrationMarker(inner: string): { url: string | null; caption: string } {
  const parts = inner.split("|").map((s) => s.trim());
  const maybeUrl = parts[0] || "";
  const caption = parts.slice(1).join(" | ").trim() || maybeUrl;
  if (/^(\/objstore\/|\/uploads\/|https?:\/\/)/i.test(maybeUrl)) {
    return { url: maybeUrl, caption };
  }
  // Caption-only placeholder (no image URL yet)
  return { url: null, caption: inner.trim() };
}

/** True when a ## heading should start a new spine chapter (not a section). */
function isSpineChapterTitle(title: string): boolean {
  return /^(Chapter\s+\d+|Part\s+\d+|Day\s+\d+|Unit\s+\d+|Lesson\s+\d+|About\b|Introduction\b|Conclusion\b|Prologue\b|Epilogue\b|Foreword\b|Afterword\b|Appendix\b|Preface\b|Disclaimer\b)/i.test(
    title.trim(),
  );
}

/**
 * Parse the full Markdown content string into spine chapters.
 *
 * Spine breaks on `# …`, `## Chapter/Part/About/…`, or plain "Chapter N" lines.
 * Other `##` section headers and all `###` stay inside the chapter as <h2>/<h3>.
 * (Splitting every ##/### produced 400–500 files — D2D/Kobo reject those.)
 */
export function parseChapters(
  content: string,
  imageMap: Map<string, string> = new Map(),
  opts?: { pictureBook?: boolean },
): ParsedChapter[] {
  const paragraphs = content.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const mdHeading = /^(#{1,3})\s+(.+)/;
  const plainPattern = /^(Chapter\s+[\dIVXLCDM]+(?:\s*[.:\-—]\s*.*)?|Part\s+[\dIVXLCDM]+(?:\s*[.:\-—]\s*.*)?|Prologue|Epilogue|Foreword|Introduction|Conclusion|Afterword)/i;

  const rawChapters: { title: string; paras: string[] }[] = [];
  let current: { title: string; paras: string[] } = { title: "Introduction", paras: [] };

  for (const para of paragraphs) {
    const mdMatch = para.match(mdHeading);
    const hashes = mdMatch?.[1] || "";
    const mdTitle = (mdMatch?.[2] || "").trim();
    const isSpineMd =
      !!mdMatch &&
      (hashes === "#" || (hashes === "##" && isSpineChapterTitle(mdTitle)));
    const plainMatch = !isSpineMd ? para.match(plainPattern) : null;

    if (isSpineMd || (plainMatch && para.split(/\s+/).length <= 8)) {
      if (current.paras.length > 0) rawChapters.push(current);
      const rawTitle = isSpineMd ? mdTitle : para;
      current = { title: String(rawTitle).replace(/^#{1,3}\s*/, "").trim(), paras: [] };
      // Heading followed by body on the next line (single newline) — keep the body.
      const rest = isSpineMd ? para.split("\n").slice(1).join("\n").trim() : "";
      if (rest) current.paras.push(rest);
    } else {
      current.paras.push(para);
    }
  }
  if (current.paras.length > 0 || rawChapters.length === 0) {
    rawChapters.push(current);
  }

  // Drop empty title-only shells (e.g. `# Book Title` with no body before ## Chapter 1)
  const isSceneBreak = (p: string) =>
    /^(\*{3,}|-{3,}|_{3,}|\*\s*\*\s*\*|—\s*—\s*—)$/.test(p);
  const chaptersWithBody = rawChapters.filter(
    (ch) => ch.paras.some((p) => !isSceneBreak(p)),
  );
  const usable = (chaptersWithBody.length > 0 ? chaptersWithBody : rawChapters).map((ch) => {
    const paras = [...ch.paras];
    while (paras.length > 1 && isSceneBreak(paras[paras.length - 1])) paras.pop();
    return { ...ch, paras };
  });

  return usable.map((ch, idx) => {
    const chId = slugify(ch.title, idx + 1);
    if (opts?.pictureBook && PICTURE_PAGE_TITLE.test(ch.title)) {
      return buildPictureBookPage(ch, chId, imageMap);
    }
    const bodyLines: string[] = [];

    for (const para of ch.paras) {
      // Inline illustration markers — embed image when URL is known
      const illustMatch = para.match(/^\[ILLUSTRATION:\s*(.*?)\]$/i);
      if (illustMatch) {
        const { url, caption } = parseIllustrationMarker(illustMatch[1]);
        const embedded = url ? imageMap.get(url) : undefined;
        if (embedded) {
          bodyLines.push(
            `<div class="illustration"><img src="../images/${xmlEscape(embedded)}" alt="${xmlEscape(caption.slice(0, 120))}"/>` +
              (caption ? `<p class="caption">${xmlEscape(caption)}</p>` : "") +
              `</div>`,
          );
        } else {
          // No file available — omit broken placeholder text for KDP fiction uploads
          if (caption && !url) {
            bodyLines.push(`<div class="illustration"><p class="caption">${xmlEscape(caption)}</p></div>`);
          }
        }
        continue;
      }
      // Markdown image
      const mdImg = para.match(/^!\[([^\]]*)\]\(([^)]+)\)/);
      if (mdImg) {
        const alt = mdImg[1] || "";
        const src = mdImg[2];
        const embedded = imageMap.get(src);
        if (embedded) {
          bodyLines.push(
            `<div class="illustration"><img src="../images/${xmlEscape(embedded)}" alt="${xmlEscape(alt)}"/>` +
              (alt ? `<p class="caption">${xmlEscape(alt)}</p>` : "") +
              `</div>`,
          );
        } else if (alt) {
          bodyLines.push(`<div class="illustration"><p class="caption">${xmlEscape(alt)}</p></div>`);
        }
        continue;
      }
      // Scene break
      if (isSceneBreak(para)) {
        bodyLines.push(`<p class="scene-break">* * *</p>`);
        continue;
      }
      // In-chapter ## / ### (section headers that are not spine breaks)
      const h2Match = para.match(/^##\s+(.+)/);
      if (h2Match) {
        bodyLines.push(`<h2>${xmlEscape(h2Match[1].trim())}</h2>`);
        continue;
      }
      const h3Match = para.match(/^###\s+(.+)/);
      if (h3Match) {
        bodyLines.push(`<h3>${xmlEscape(h3Match[1].trim())}</h3>`);
        continue;
      }
      // Sub-heading inside chapter (bold-only line or short all-caps)
      const wordCount = para.split(/\s+/).length;
      if (wordCount <= 8 && /^[*_](.+)[*_]$/.test(para)) {
        const inner = xmlEscape(para.replace(/^[*_]+|[*_]+$/g, "").trim());
        bodyLines.push(`<h3>${inner}</h3>`);
        continue;
      }
      // Normal paragraph — handle sub-lines
      if (para.includes("\n")) {
        para.split("\n").filter(Boolean).forEach(line => {
          bodyLines.push(`<p>${paraToXhtml(line)}</p>`);
        });
      } else {
        bodyLines.push(`<p>${paraToXhtml(para)}</p>`);
      }
    }

    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${xmlEscape(ch.title)}</title>
  <link rel="stylesheet" type="text/css" href="../stylesheet.css"/>
</head>
<body>
  <section epub:type="chapter" class="chapter">
    <h1 class="chapter-title">${xmlEscape(ch.title)}</h1>
    ${bodyLines.join("\n    ")}
  </section>
</body>
</html>`;

    return { id: chId, filename: `chapters/${chId}.xhtml`, title: ch.title, xhtml };
  });
}

/**
 * Picture-book story page — matches the flipbook reader: big bold story text, the
 * illustration on its own page, no visible page title and no visible caption
 * (the caption stays as image alt text for accessibility).
 * A heading is present for Draft2Digital's content screen, then clipped out of
 * the page so readers still see only the story text.
 */
function buildPictureBookPage(
  ch: { title: string; paras: string[] },
  chId: string,
  imageMap: Map<string, string>,
): ParsedChapter {
  const shortTitle = ch.title.replace(PICTURE_PAGE_TITLE, "").trim() || ch.title;
  const textLines: string[] = [];
  const art: string[] = [];
  for (const para of ch.paras) {
    for (const raw of para.split("\n")) {
      const line = raw.trim();
      if (!line || /^(\*{3,}|-{3,}|_{3,})$/.test(line)) continue;
      const illust = line.match(/^\[ILLUSTRATION:\s*(.*?)\]$/i);
      if (illust) {
        const { url, caption } = parseIllustrationMarker(illust[1]);
        const embedded = url ? imageMap.get(url) : undefined;
        if (embedded) {
          art.push(
            `<div class="pb-illustration"><img src="../images/${xmlEscape(embedded)}" alt="${xmlEscape(caption)}"/></div>`,
          );
        }
        continue;
      }
      textLines.push(`<p>${paraToXhtml(line)}</p>`);
    }
  }
  const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${xmlEscape(shortTitle)}</title>
  <link rel="stylesheet" type="text/css" href="../stylesheet.css"/>
</head>
<body>
  <section epub:type="chapter" class="pb-page">
    <h1 class="d2d-detect" aria-hidden="true">${xmlEscape(shortTitle)}</h1>
    <div class="pb-text">
      ${textLines.join("\n      ")}
    </div>
    ${art.join("\n    ")}
  </section>
</body>
</html>`;
  return { id: chId, filename: `chapters/${chId}.xhtml`, title: shortTitle, xhtml };
}

/**
 * Picture-book store EPUBs keep story text + illustrations, then 4–8 child activities.
 * Draft2Digital flagged empty picture-book pages / ~279 story words as insufficient length;
 * do not ship story-only files or grown-up padding for this book type.
 */
export function preparePictureBookDistributionContent(
  content: string,
  genre?: string | null,
  title = "this story",
): string {
  return ensurePictureBookStoreContent(content, title, genre);
}

/** Store TOC: one story entry, then the child activities — not numbered story pages. */
export function pictureBookTocChapters(chapters: ParsedChapter[]): ParsedChapter[] {
  const toc: ParsedChapter[] = [];
  let storyAdded = false;
  for (const chapter of chapters) {
    const isStoryPage = /class="pb-page"/.test(chapter.xhtml);
    if (isStoryPage) {
      if (!storyAdded) {
        toc.push({ ...chapter, title: "The Story" });
        storyAdded = true;
      }
      continue;
    }
    toc.push(chapter);
  }
  return toc.length ? toc : chapters;
}

/** Collect unique illustration / markdown image URLs from manuscript. */
function collectImageUrls(content: string): string[] {
  const urls = new Set<string>();
  for (const m of content.matchAll(/\[ILLUSTRATION:\s*([^\]]+)\]/gi)) {
    const { url } = parseIllustrationMarker(m[1]);
    if (url) urls.add(url);
  }
  for (const m of content.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
    if (m[1]) urls.add(m[1].trim());
  }
  return [...urls];
}

async function loadIllustrationBuffer(url: string): Promise<Buffer | null> {
  try {
    if (url.startsWith("/objstore/")) {
      const localMirror = path.join(process.cwd(), "uploads", url.replace(/^\/objstore\//, ""));
      if (fs.existsSync(localMirror) && fs.statSync(localMirror).size > 500) {
        return fs.readFileSync(localMirror);
      }
      const buf = await downloadBufferFromObjStore(url).catch(() => null);
      if (buf?.length) return buf;
    }
    if (url.startsWith("/uploads/")) {
      const local = path.join(process.cwd(), url.replace(/^\//, ""));
      if (fs.existsSync(local)) return fs.readFileSync(local);
    }
    if (/^https?:\/\//i.test(url)) {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    }
    // Fallback via cover loader (handles objstore covers-style paths)
    return await loadCoverBuffer(url);
  } catch {
    return null;
  }
}

async function toJpegBuffer(input: Buffer): Promise<Buffer> {
  return sharp(input).rotate().jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

// ─── File builders ───────────────────────────────────────────────────────────

/** EPUB OCF container namespace. Draft2Digital EpubCheck fails without this exact value. */
export const EPUB_CONTAINER_NS = "urn:oasis:names:tc:opendocument:xmlns:container";

function buildContainerXml(): string {
  // EPUB OCF requires this exact namespace. A wrong xmlns makes EpubCheck
  // report RSC-003, and Draft2Digital then refuses the file as unreadable.
  return `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="${EPUB_CONTAINER_NS}">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;
}

/**
 * Rewrite an EPUB so Draft2Digital / EpubCheck can open it:
 * mimetype first and uncompressed, correct container namespace, no empty folder entries.
 * Reloading a zip with JSZip and saving again compresses mimetype and breaks D2D.
 */
export async function writeDistributionEpubZip(zip: JSZip): Promise<Buffer> {
  const out = new JSZip();
  out.file("mimetype", "application/epub+zip", { compression: "STORE", createFolders: false });

  const existingContainer = await zip.file("META-INF/container.xml")?.async("string");
  const containerXml = existingContainer
    ? existingContainer.replace(
        /xmlns="urn:oasis:schemas:container"/g,
        `xmlns="${EPUB_CONTAINER_NS}"`,
      )
    : buildContainerXml();
  out.file("META-INF/container.xml", containerXml.includes(EPUB_CONTAINER_NS) ? containerXml : buildContainerXml(), {
    createFolders: false,
  });

  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir) continue;
    if (name === "mimetype" || name === "META-INF/container.xml") continue;
    out.file(name, await file.async("nodebuffer"), { createFolders: false });
  }

  return out.generateAsync({
    type: "nodebuffer",
    mimeType: "application/epub+zip",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });
}

function firstZipEntry(buf: Buffer): { name: string; method: number } | null {
  if (buf.length < 30 || buf.readUInt32LE(0) !== 0x04034b50) return null;
  const method = buf.readUInt16LE(8);
  const nameLen = buf.readUInt16LE(26);
  return { name: buf.subarray(30, 30 + nameLen).toString("utf8"), method };
}

function buildStylesheet(): string {
  return `/* EbookGamez — Distribution ePub Stylesheet */
body {
  font-family: Georgia, "Times New Roman", serif;
  font-size: 1em;
  line-height: 1.8;
  color: #1a1a1a;
  margin: 0;
  padding: 0;
}
.chapter { margin: 0; padding: 2em 1.5em; }
h1.chapter-title {
  font-size: 1.6em;
  font-weight: bold;
  text-align: center;
  margin: 0 0 2em 0;
  padding-bottom: 0.5em;
  border-bottom: 1px solid #ccc;
  page-break-before: always;
  break-before: page;
}
h2 { font-size: 1.3em; margin: 1.5em 0 0.5em; }
h3 { font-size: 1.1em; font-style: italic; margin: 1.2em 0 0.4em; }
p {
  margin: 0 0 0;
  text-indent: 1.5em;
}
p:first-of-type, p.no-indent { text-indent: 0; }
p.scene-break {
  text-align: center;
  text-indent: 0;
  margin: 1.5em 0;
  letter-spacing: 0.5em;
}
.illustration {
  text-align: center;
  margin: 1.5em 0;
}
.illustration img {
  max-width: 100%;
  height: auto;
}
p.caption {
  font-size: 0.85em;
  font-style: italic;
  color: #555;
  text-indent: 0;
  margin-top: 0.4em;
}
.cover-page {
  text-align: center;
  page-break-after: always;
  break-after: page;
}
.cover-page img { max-width: 100%; height: auto; }
.pb-page { margin: 0; padding: 0; page-break-before: always; break-before: page; }
.pb-text {
  font-family: "Libre Baskerville", Georgia, serif;
  text-align: center;
  padding: 3em 1em 2em;
}
.pb-text p {
  font-size: 1.7em;
  font-weight: bold;
  line-height: 1.5;
  text-indent: 0;
  margin: 0 0 0.6em;
}
h1.d2d-detect {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
  white-space: nowrap;
}
nav#toc a { color: inherit; text-decoration: none; }
.pb-illustration {
  text-align: center;
  margin: 0;
  page-break-before: always;
  break-before: page;
  page-break-inside: avoid;
}
.pb-illustration img { width: 100%; max-height: 95vh; height: auto; }
code { font-family: monospace; }
strong { font-weight: bold; }
em { font-style: italic; }`;
}

function buildCoverXhtml(hasCover: boolean, title: string): string {
  const body = hasCover
    ? `<div class="cover-page"><img src="images/cover.jpg" alt="${xmlEscape(title)}" /></div>`
    : `<div class="cover-page"><h1>${xmlEscape(title)}</h1></div>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Cover</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body epub:type="cover">
  ${body}
</body>
</html>`;
}

/**
 * Full distribution EPUB checks used before KDP / Draft2Digital upload.
 * Amazon: marketing cover is uploaded SEPARATELY; manuscript may declare an
 * internal cover IMAGE in OPF, but must NOT add an HTML cover page in the spine
 * (that doubles the cover / can fail conversion).
 * @see https://kdp.amazon.com/en_US/help/topic/G6GTK3T3NUHKLEFX
 */
export async function validateDistributionEpub(buf: Buffer): Promise<string[]> {
  const issues: string[] = [];
  const first = firstZipEntry(buf);
  if (!first || first.name !== "mimetype") issues.push("EPUB mimetype must be the first zip entry");
  if (first && first.method !== 0) issues.push("EPUB mimetype must be stored uncompressed");

  const zip = await JSZip.loadAsync(buf);
  if (zip.file("OEBPS/cover.xhtml")) {
    issues.push("HTML cover.xhtml present — remove");
  }
  const container = (await zip.file("META-INF/container.xml")?.async("string")) || "";
  if (!container.includes(`xmlns="${EPUB_CONTAINER_NS}"`)) {
    issues.push("META-INF/container.xml must use the EPUB OCF namespace so Draft2Digital can open the package");
  }
  if (!/media-type="application\/oebps-package\+xml"/.test(container)) {
    issues.push("META-INF/container.xml missing OPF rootfile media-type");
  }
  const opf = await zip.file("OEBPS/content.opf")?.async("string");
  if (!opf) return [...issues, "missing content.opf"];
  issues.push(...validateEpubOpf(opf));
  if (!zip.file("OEBPS/images/cover.jpg")) issues.push("missing internal cover.jpg");

  const chapterNames = Object.keys(zip.files).filter((name) => /OEBPS\/chapters\/.+\.xhtml$/i.test(name)).sort();
  const chapterXml = await Promise.all(chapterNames.map(async (name) => [name, await zip.file(name)!.async("string")] as const));
  const picturePages = chapterXml.filter(([, xml]) => /class="pb-page"/.test(xml));
  if (picturePages.length) {
    const nav = (await zip.file("OEBPS/nav.xhtml")?.async("string")) || "";
    if (!/>The Story</.test(nav)) issues.push("picture-book store contents must list The Story, then the activities");
    if (/class="pb-title"/.test(picturePages.map(([, xml]) => xml).join("\n"))) {
      issues.push("picture-book story pages must not show visible page titles");
    }
    for (const [name, xml] of picturePages) {
      if (!/class="d2d-detect"/.test(xml)) issues.push(`${name} missing hidden Draft2Digital detector heading`);
      if (!/class="pb-text"/.test(xml)) issues.push(`${name} missing picture-book story text`);
    }
  }
  return issues;
}

export function validateEpubOpf(opf: string): string[] {
  const issues: string[] = [];
  if (/id="cover-page"/.test(opf) || /href="cover\.xhtml"/.test(opf)) {
    issues.push(
      "HTML cover page (cover.xhtml / cover-page) must not be in the EPUB package for KDP — upload marketing cover separately; keep only cover-image in OPF",
    );
  }
  if (/itemref[^>]*idref="cover-page"/.test(opf)) {
    issues.push("cover-page must not appear in the spine");
  }
  if (!/properties="cover-image"/.test(opf) && !/properties='cover-image'/.test(opf)) {
    issues.push("missing cover-image properties on internal cover (KDP expects an internal cover image declared in OPF)");
  }
  return issues;
}

function buildContentOpf(
  meta: EpubMeta,
  chapters: ParsedChapter[],
  hasCover: boolean,
  images: EpubImageAsset[] = [],
  opts?: { navInSpine?: boolean },
): string {
  const manifestItems = chapters.map(ch =>
    `    <item id="${ch.id}" href="${ch.filename}" media-type="application/xhtml+xml"/>`
  ).join("\n");
  const spineItems = [
    ...(opts?.navInSpine ? [`    <itemref idref="nav"/>`] : []),
    ...chapters.map(ch => `    <itemref idref="${ch.id}"/>`),
  ].join("\n");
  // KDP Method 1: cover IMAGE only — no HTML cover.xhtml in manifest/spine
  const coverImageItem = hasCover
    ? `    <item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>\n`
    : "";
  const imageItems = images
    .map(
      (img, i) =>
        `    <item id="img-${i + 1}" href="images/${img.filename}" media-type="${img.mediaType}"/>`,
    )
    .join("\n");
  const coverMeta = hasCover ? `\n    <meta name="cover" content="cover-image"/>` : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf"
         xmlns:dc="http://purl.org/dc/elements/1.1/"
         xmlns:dcterms="http://purl.org/dc/terms/"
         version="3.0"
         unique-identifier="book-uuid"
         xml:lang="en">
  <metadata>
    <dc:identifier id="book-uuid">urn:uuid:${meta.uuid}</dc:identifier>
    <meta refines="#book-uuid" property="identifier-type" scheme="xsd:string">uuid</meta>
    <dc:title>${xmlEscape(meta.title)}</dc:title>
    <dc:creator id="author">${xmlEscape(meta.author)}</dc:creator>
    <meta refines="#author" property="role" scheme="marc:relators">aut</meta>
    <dc:description>${xmlEscape(meta.description)}</dc:description>
    <dc:publisher>${xmlEscape(meta.publisher)}</dc:publisher>
    <dc:language>${meta.language}</dc:language>
    <dc:subject>${xmlEscape(meta.genre)}</dc:subject>
    <meta property="dcterms:modified">${meta.dateModified}T00:00:00Z</meta>${coverMeta}
  </metadata>
  <manifest>
    <item id="ncx"        href="toc.ncx"       media-type="application/x-dtbncx+xml"/>
    <item id="nav"        href="nav.xhtml"      media-type="application/xhtml+xml" properties="nav"/>
    <item id="stylesheet" href="stylesheet.css" media-type="text/css"/>
${coverImageItem}${imageItems ? imageItems + "\n" : ""}${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>`;
}

function buildNcx(meta: EpubMeta, chapters: ParsedChapter[]): string {
  const navPoints = chapters.map((ch, i) => `  <navPoint id="np-${i + 1}" playOrder="${i + 1}">
    <navLabel><text>${xmlEscape(ch.title)}</text></navLabel>
    <content src="${ch.filename}"/>
  </navPoint>`).join("\n");

  // EPUB 3 forbids external identifiers in DOCTYPE (epubcheck OPF-073).
  // D2D validates with Epubcheck — keep NCX but omit the Daisy DTD line.
  return `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="en">
  <head>
    <meta name="dtb:uid" content="urn:uuid:${meta.uuid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${xmlEscape(meta.title)}</text></docTitle>
  <navMap>
${navPoints}
  </navMap>
</ncx>`;
}

function buildNavXhtml(meta: EpubMeta, chapters: ParsedChapter[]): string {
  const tocItems = chapters.map(ch =>
    `      <li><a href="${ch.filename}">${xmlEscape(ch.title)}</a></li>`
  ).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="stylesheet.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
${tocItems}
    </ol>
  </nav>
</body>
</html>`;
}

/** Strip URLs / sync junk / writing briefs from author & description for store metadata. */
export function sanitizeKdpMetadataText(s: string): string {
  return cleanCatalogDescription(s || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\bEBOOKGAMEZ\.COM\b/gi, "EbookGamez")
    .replace(/\s+/g, " ")
    .trim();
}

// ─── Cover image fetching ────────────────────────────────────────────────────

async function fetchCoverBuffer(coverUrl: string | null | undefined): Promise<Buffer | null> {
  if (!coverUrl) return null;

  // Try local filesystem first
  const localPath = path.join(process.cwd(), coverUrl.replace(/^\//, "").replace(/^objstore\//, "uploads/covers/"));
  if (fs.existsSync(localPath)) {
    return fs.readFileSync(localPath);
  }

  // Try the app URL (for objstore paths served via /objstore/...)
  try {
    const baseUrl = process.env.REPL_DEV_DOMAIN
      ? `https://${process.env.REPL_DEV_DOMAIN}`
      : "http://localhost:5000";
    const urlPath = coverUrl.startsWith("http")
      ? coverUrl
      : `${baseUrl}${coverUrl.startsWith("/") ? "" : "/"}${coverUrl}`;
    const res = await fetch(urlPath, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const arrayBuf = await res.arrayBuffer();
      return Buffer.from(arrayBuf);
    }
  } catch {
    // fall through — cover just won't be embedded
  }

  return null;
}

// ─── Main export ─────────────────────────────────────────────────────────────

export async function generateDistributionEpub(
  draftId: number,
  opts?: { appendMarkdown?: string; authorName?: string; contentOverride?: string },
): Promise<Buffer> {
  // Fetch draft
  const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, draftId));
  if (!draft) throw new Error(`Draft ${draftId} not found`);

  // Try to get the published book's author (title match) — never put URLs in author
  let authorName = "EbookGamez";
  try {
    const [pub] = await db.select({ author: books.author })
      .from(books)
      .where(eq(books.title, draft.title));
    if (pub?.author) authorName = pub.author;
  } catch {}
  authorName = sanitizeKdpMetadataText(authorName) || "EbookGamez";
  if (/replit|http|www\.|\.com\/|\.app/i.test(authorName)) authorName = "EbookGamez";
  if (opts?.authorName) authorName = sanitizeKdpMetadataText(opts.authorName) || authorName;

  const title = draft.title || "Untitled";
  let description = sanitizeKdpMetadataText(
    draft.description || `A ${draft.genre} ebook by ${authorName}.`,
  );
  if (description.length < 40) {
    description = `A ${draft.genre || "fiction"} novel by ${authorName}.`;
  }
  const genre = draft.genre || "Fiction";
  const baseContent = opts?.contentOverride || draft.content || draft.outline || "";
  const rawContent = opts?.appendMarkdown
    ? `${baseContent.trimEnd()}\n\n${opts.appendMarkdown.trim()}\n`
    : baseContent;
  const pictureBook = isChildrensPictureBookContent(baseContent, genre);
  const content = pictureBook
    ? preparePictureBookDistributionContent(rawContent, genre, title)
    : rawContent;

  const meta: EpubMeta = {
    uuid: crypto.randomUUID(),
    title,
    author: authorName,
    description,
    publisher: "EbookGamez",
    language: "en",
    genre,
    dateModified: new Date().toISOString().slice(0, 10),
  };

  // Load interior illustrations (embed real images, not caption-only placeholders)
  const imageUrls = collectImageUrls(content);
  const imageMap = new Map<string, string>();
  const imageAssets: EpubImageAsset[] = [];
  let imgIdx = 0;
  for (const url of imageUrls) {
    const raw = await loadIllustrationBuffer(url);
    if (!raw?.length) continue;
    imgIdx++;
    const filename = `illust-${String(imgIdx).padStart(3, "0")}.jpg`;
    try {
      const jpeg = await toJpegBuffer(raw);
      imageMap.set(url, filename);
      imageAssets.push({ filename, buffer: jpeg, mediaType: "image/jpeg" });
    } catch {
      // skip unreadable image
    }
  }

  const chapters = parseChapters(content, imageMap, {
    pictureBook,
  });
  const tocChapters = pictureBook ? pictureBookTocChapters(chapters) : chapters;

  // Fetch cover — always store as real JPEG (fixes PNG-bytes labelled as JPEG)
  const coverUrl = draft.coverUrl || draft.backgroundUrl;
  let coverBuffer = (await loadCoverBuffer(coverUrl)) || (await fetchCoverBuffer(coverUrl));
  if (coverBuffer) {
    try {
      coverBuffer = await toJpegBuffer(coverBuffer);
    } catch {
      coverBuffer = null;
    }
  }
  const hasCover = coverBuffer !== null;

  // ── Build ZIP ──
  // Avoid empty directory entries (META-INF/, OEBPS/) — some store parsers choke.
  const zip = new JSZip();

  // mimetype — MUST be first and uncompressed (STORE), no extra fields
  zip.file("mimetype", "application/epub+zip", { compression: "STORE", createFolders: false });
  zip.file("META-INF/container.xml", buildContainerXml(), { createFolders: false });
  zip.file("OEBPS/content.opf", buildContentOpf(meta, chapters, hasCover, imageAssets, { navInSpine: pictureBook }), { createFolders: false });
  zip.file("OEBPS/toc.ncx", buildNcx(meta, tocChapters), { createFolders: false });
  zip.file("OEBPS/nav.xhtml", buildNavXhtml(meta, tocChapters), { createFolders: false });
  zip.file("OEBPS/stylesheet.css", buildStylesheet(), { createFolders: false });
  // KDP: do NOT add cover.xhtml HTML page — marketing cover is a separate KDP upload;
  // internal cover is the JPEG declared with properties="cover-image" only.

  if (hasCover && coverBuffer) {
    zip.file("OEBPS/images/cover.jpg", coverBuffer, { createFolders: false });
  }
  for (const img of imageAssets) {
    zip.file(`OEBPS/images/${img.filename}`, img.buffer, { createFolders: false });
  }
  for (const ch of chapters) {
    zip.file(`OEBPS/chapters/${ch.id}.xhtml`, ch.xhtml, { createFolders: false });
  }

  return writeDistributionEpubZip(zip);
}
