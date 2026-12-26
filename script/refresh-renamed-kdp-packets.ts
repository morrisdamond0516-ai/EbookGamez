/**
 * Refresh KDP / Draft2Digital upload packets for books that were RENAMED in Cover Review.
 * Local files only — no AI text or image credits.
 *
 * Finds renamed books by the TITLE_REPAIR record in draft.description (previousTitles) and every
 * packet folder under tmp/kdp-* whose kdp-listing.txt has that "Draft ID".
 *
 *   node script/run-tsx.mjs script/refresh-renamed-kdp-packets.ts --phase=lists --dry-run
 *   node script/run-tsx.mjs script/refresh-renamed-kdp-packets.ts --phase=lists
 *   node script/run-tsx.mjs script/refresh-renamed-kdp-packets.ts --phase=prep [--reupload=725]
 *   npx tsx script/build-kdp-print-ready-47.ts --groups=<printed by prep> --only=<printed by prep>
 *   node script/run-tsx.mjs script/refresh-renamed-kdp-packets.ts --phase=finish
 *   node script/run-tsx.mjs script/refresh-renamed-kdp-packets.ts --phase=waiting
 *
 * Optional: --ids=725,629 to limit the books.
 *
 * waiting: writes WAITING-FOR-NEW-TITLE.txt into packets of books still in the Title Adjustments Queue
 *          (and removes it once the title is settled) + tmp/KDP-WAITING-FOR-NEW-TITLES.txt
 *
 * lists  : old title → new title in shared/kdpQueues.ts, kdpMoneyPriority.ts, kdpBookPack.ts, docs/kdp-*
 * prep   : backup → rename folder → paste sheets / README text → new EPUB → new cover (stretch + polish, no crop)
 * finish : copy the fresh 6x9 interior + paperback wrap into every slot, rebuild the hardcover wrap,
 *          validate EPUB, pack-quality check, write tmp/RENAMED-PACKETS-REPORT.txt
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import sharp from "sharp";
import pg from "pg";
import { PDFDocument } from "pdf-lib";
import { parseTitleRepairFromDescription } from "../shared/titleRepairMetadata.ts";
import { KDP_EBOOK_COVER, KDP_PAPERBACK_FRONT_300DPI } from "../shared/kdpCoverDimensions.ts";
import { KDP_MONEY_PRIORITY } from "../shared/kdpMoneyPriority.ts";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const PHASE = arg("phase") || "prep";
const DRY = process.argv.includes("--dry-run");
const ONLY_IDS = arg("ids") ? new Set(arg("ids")!.split(",").map(Number)) : null;
const REUPLOAD_IDS = new Set((arg("reupload") || "").split(",").map(Number).filter(Boolean));

const TMP = path.join(process.cwd(), "tmp");
const STATE_FILE = path.join(TMP, "_renamed-refresh-state.json");
const BACKUP_ROOT = path.join(TMP, "_renamed-packet-backup");
const REPORT_FILE = path.join(TMP, "RENAMED-PACKETS-REPORT.txt");
/** Roots that get print-ready/ interiors + wraps (build-kdp-print-ready-47 understands these folders). */
const PRINT_ROOTS = new Set(["kdp-upload-now", "kdp-money-priority", "kdp-kids-upload-now", "kdp-holiday-upload-now"]);
/** Roots whose folder slug uses the short store title (listingTitle) instead of the full title. */
const SHORT_SLUG_ROOTS = new Set(["kdp-money-priority", "kdp-kids-upload-now", "kdp-holiday-upload-now"]);

// ---------- title helpers ----------
const splitTitle = (t: string) => {
  const i = t.indexOf(": ");
  return i > 0 ? { main: t.slice(0, i).trim(), sub: t.slice(i + 2).trim() } : { main: t.trim(), sub: "" };
};
const slugify = (t: string, max = 52) =>
  t.toLowerCase().replace(/[’']/g, "-").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, max);
const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
const keywordBase = (t: string) =>
  t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 3).slice(0, 4).join(" ");
const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();

type Book = {
  id: number;
  newTitle: string;
  newMain: string;
  newSub: string;
  oldTitles: string[];
  coverUrl: string | null;
  content: string;
};

type FolderJob = { id: number; root: string; oldName: string; newName: string };

/** Money-priority folders are "NN-slug" by rank; some paste sheets carry live-site IDs, so the rank is the reliable key. */
function listPacketFolders(): { root: string; name: string; id: number }[] {
  const out: { root: string; name: string; id: number }[] = [];
  for (const root of fs.readdirSync(TMP).filter((d) => /^kdp-/.test(d) && fs.statSync(path.join(TMP, d)).isDirectory())) {
    for (const name of fs.readdirSync(path.join(TMP, root))) {
      const dir = path.join(TMP, root, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      const rank = Number(name.match(/^(\d+)-/)?.[1]);
      if (root === "kdp-money-priority" && rank) {
        const item = KDP_MONEY_PRIORITY.find((b) => b.rank === rank);
        if (item) out.push({ root, name, id: item.draftId });
        continue;
      }
      for (const sheet of ["kdp-listing.txt", "KDP-PASTE-ALL.txt"]) {
        const p = path.join(dir, sheet);
        const m = fs.existsSync(p) ? fs.readFileSync(p, "utf8").match(/Draft ID:\s*(\d+)/) : null;
        if (m) {
          out.push({ root, name, id: Number(m[1]) });
          break;
        }
      }
    }
  }
  return out;
}

async function loadRenamedBooks(ids: number[]): Promise<Map<number, Book>> {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const { rows } = await pool.query(
    `select id, title, description, cover_url, background_url, content from draft_ebooks where id = any($1)`,
    [ids],
  );
  await pool.end();
  const books = new Map<number, Book>();
  for (const r of rows) {
    const repair = parseTitleRepairFromDescription(r.description);
    const newTitle = String(r.title || "").trim();
    const oldTitles = [...new Set((repair?.previousTitles || []).map((t: string) => t.trim()))].filter(
      (t) => t && norm(t) !== norm(newTitle),
    );
    if (!newTitle || !oldTitles.length) continue;
    const { main, sub } = splitTitle(newTitle);
    books.set(r.id, {
      id: r.id,
      newTitle,
      newMain: main,
      newSub: sub,
      oldTitles,
      coverUrl: r.cover_url || r.background_url || null,
      content: r.content || "",
    });
  }
  return books;
}

const byLength = (pairs: [string, string][]) =>
  pairs.filter(([a, z]) => a && a.length >= 6 && a !== z).sort((x, y) => y[0].length - x[0].length);

const plainWords = (t: string) => plain(t.replace(/[-–—]/g, " "));

/** Anywhere in text: the full old title. */
function textPairs(b: Book): [string, string][] {
  return byLength(b.oldTitles.map((old) => [old, b.newTitle] as [string, string]));
}

/** Lowercase keyword forms ("the memory merchant", "memory merchant cyberpunk novel") — whole words only. */
function keywordPairs(b: Book): [string, string][] {
  const pairs: [string, string][] = [];
  for (const old of b.oldTitles) {
    pairs.push([plain(old), plainWords(b.newTitle)]);
    pairs.push([plain(splitTitle(old).main), plainWords(b.newMain)]);
    pairs.push([`${keywordBase(old)} novel`, `${keywordBase(b.newTitle.replace(/[-–—]/g, " "))} novel`]);
  }
  return byLength(pairs);
}

function replaceWords(line: string, from: string, to: string): string {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return line.replace(new RegExp(`(?<![\\w-])${esc}(?![\\w-])`, "g"), to);
}

/** Short old title ("Thornwood Academy") — only on short heading-style lines, never in descriptions (it may be a place in the story). */
function mainPairs(b: Book): [string, string][] {
  return byLength(b.oldTitles.filter((o) => splitTitle(o).sub).map((o) => [splitTitle(o).main, b.newMain] as [string, string]));
}

/** Folder / file slugs — only where they sit in a path or file name. */
function slugPairs(b: Book): [string, string][] {
  const pairs: [string, string][] = [];
  for (const old of b.oldTitles) {
    for (const n of [52, 48]) pairs.push([slugify(old, n), slugify(b.newTitle, n)]);
    if (splitTitle(old).sub) pairs.push([slugify(splitTitle(old).main, 52), slugify(b.newMain, 52)]);
  }
  return byLength(pairs);
}

function replaceSlug(line: string, from: string, to: string): string {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return line.replace(new RegExp(`(?<=[\\/\\\\]|\\b\\d{2}-)${esc}|${esc}(?=\\.(?:epub|pdf|jpg|png|docx)|-interior)`, "g"), to);
}

/** "Title:" / "Subtitle:" lines: store Title gets the main title, Subtitle gets the new subtitle when the new title has one. */
function fixTitleLines(text: string, b: Book): string {
  const olds = new Set(b.oldTitles.flatMap((t) => [norm(t), norm(splitTitle(t).main)]));
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*(?:Title|Book title|Title \(KDP\)|Title \(D2D\))\s*:\s*)(.+)$/i);
    if (!m || !olds.has(norm(m[2]))) continue;
    lines[i] = m[1] + b.newMain;
    if (b.newSub) {
      const next = lines[i + 1] || "";
      const sm = next.match(/^(\s*Subtitle\s*:\s*)(.*)$/i);
      if (sm) lines[i + 1] = sm[1] + b.newSub;
      else lines.splice(i + 1, 0, `Subtitle: ${b.newSub}`);
    }
  }
  return lines.join(text.includes("\r\n") ? "\r\n" : "\n");
}

function rewriteText(file: string, b: Book, extraPairs: [string, string][], changes: string[]): boolean {
  const before = fs.readFileSync(file, "utf8");
  const isDescription = /DESCRIPTION/i.test(path.basename(file));
  const eol = before.includes("\r\n") ? "\r\n" : "\n";
  let after = fixTitleLines(before, b)
    .split(/\r?\n/)
    .map((line) => {
      for (const [from, to] of [...extraPairs, ...textPairs(b)]) line = line.split(from).join(to);
      for (const [from, to] of keywordPairs(b)) line = replaceWords(line, from, to);
      if (!isDescription && line.length <= 140) for (const [from, to] of mainPairs(b)) line = line.split(from).join(to);
      for (const [from, to] of slugPairs(b)) line = replaceSlug(line, from, to);
      return line;
    })
    .join(eol);
  if (after === before) return false;
  const a = before.split(/\r?\n/);
  const z = after.split(/\r?\n/);
  for (let i = 0; i < z.length; i++) if (a[i] !== z[i] && z[i]?.trim()) changes.push(`    ${path.basename(file)}: ${z[i].trim().slice(0, 160)}`);
  if (!DRY) fs.writeFileSync(file, after, "utf8");
  return true;
}

function hasOldTitle(file: string, b: Book): boolean {
  const isDescription = /DESCRIPTION/i.test(path.basename(file));
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .some(
      (line) =>
        b.oldTitles.some((o) => line.includes(o)) ||
        (!isDescription && line.length <= 140 && mainPairs(b).some(([m]) => line.includes(m))),
    );
}

function walkFiles(dir: string, deep = true): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (deep) out.push(...walkFiles(p, deep));
    } else out.push(p);
  }
  return out;
}

// ---------- phase: lists ----------
async function phaseLists() {
  const folders = listPacketFolders();
  const codeFiles = ["shared/kdpQueues.ts", "shared/kdpMoneyPriority.ts", "shared/kdpBookPack.ts"];
  const ids = new Set<number>();
  for (const f of codeFiles) for (const m of fs.readFileSync(f, "utf8").matchAll(/draftId:\s*(\d+)|fictionFromExisting\(\d+,\s*(\d+)|fromPack\(\d+,\s*(\d+)/g)) ids.add(Number(m[1] || m[2] || m[3]));
  for (const f of folders) ids.add(f.id);
  const books = await loadRenamedBooks([...ids].filter((i) => !ONLY_IDS || ONLY_IDS.has(i)));
  const plan = folderPlan(folders, books);

  for (const f of codeFiles) {
    const before = fs.readFileSync(f, "utf8");
    let after = before;
    for (const b of books.values()) {
      for (const old of b.oldTitles) {
        const o = splitTitle(old);
        after = after.split(`"${old}"`).join(`"${b.newTitle}"`);
        const kw = plain(o.main);
        if (kw.length >= 6) {
          after = after.replace(new RegExp(`"([a-z0-9 ]*)\\b${kw}\\b([a-z0-9 ]*)"`, "g"), (_m, a, z) => `"${a}${plainWords(b.newMain)}${z}"`);
        }
        if (o.sub) {
          after = after.split(`listingTitle: "${o.main}"`).join(`listingTitle: "${b.newMain}"`);
          after = after.split(`title: "${o.main}"`).join(`title: "${b.newMain}"`);
          if (b.newSub) after = after.split(`subtitle: "${o.sub}"`).join(`subtitle: "${b.newSub}"`);
        }
      }
    }
    for (const j of plan) after = after.split(`/${j.oldName}"`).join(`/${j.newName}"`);
    if (after !== before) {
      const n = after.split("\n").filter((l, i) => l !== before.split("\n")[i]).length;
      console.log(`${DRY ? "[dry] " : ""}${f}: ${n} lines changed`);
      if (!DRY) fs.writeFileSync(f, after, "utf8");
    }
  }

  const docs = fs.readdirSync("docs").filter((d) => /^kdp-.*\.(md|csv|txt)$/i.test(d)).map((d) => path.join("docs", d));
  for (const f of docs) {
    const changes: string[] = [];
    let touched = false;
    for (const b of books.values()) {
      const pairs = plan.filter((j) => j.id === b.id).map((j) => [j.oldName, j.newName] as [string, string]);
      touched = rewriteText(f, b, pairs, changes) || touched;
    }
    if (touched) console.log(`${DRY ? "[dry] " : ""}${f}: ${changes.length} lines changed`);
  }
  console.log(`\nRenamed books on the lists: ${books.size}`);
  for (const b of books.values()) console.log(`  #${b.id} ${b.oldTitles.join(" / ")}  →  ${b.newTitle}`);
}

function folderPlan(folders: { root: string; name: string; id: number }[], books: Map<number, Book>): FolderJob[] {
  const jobs: FolderJob[] = [];
  for (const f of folders) {
    const b = books.get(f.id);
    if (!b) continue;
    const prefix = f.name.match(/^\d+-/)?.[0] || "";
    const oldSlug = f.name.slice(prefix.length);
    const max = f.root === "kdp-pack" ? 48 : 52;
    const newSlug = slugify(SHORT_SLUG_ROOTS.has(f.root) ? b.newMain : b.newTitle, max);
    const stillOld = b.oldTitles.some((t) => oldSlug.startsWith(slugify(splitTitle(t).main, 20)));
    jobs.push({ id: f.id, root: f.root, oldName: f.name, newName: stillOld ? prefix + newSlug : f.name });
  }
  return jobs;
}

// ---------- covers ----------
async function stretchPolish(src: Buffer, w: number, h: number): Promise<Buffer> {
  const { stretchPolishCover } = await import("../server/kdpCoverPrepare.ts");
  return stretchPolishCover(src, w, h);
}

async function writeCoverSet(dir: string, root: string, original: Buffer) {
  const { HARDCOVER_6X9 } = await import("../server/kdpCoverArt.ts");
  const inPx = (n: number) => Math.round(n * 300);
  const paper = KDP_PAPERBACK_FRONT_300DPI["6x9"];
  const kdpEbook = await stretchPolish(original, KDP_EBOOK_COVER.idealWidth, KDP_EBOOK_COVER.idealHeight);
  const d2dEbook = await stretchPolish(original, 1600, 2400);
  const pbFront = await stretchPolish(original, paper.width, paper.height);
  const hcFront = await stretchPolish(original, inPx(HARDCOVER_6X9.boardW), inPx(HARDCOVER_6X9.boardH));
  const full = PRINT_ROOTS.has(root);
  const put = (rel: string, buf: Buffer, always = full) => {
    const p = path.join(dir, rel);
    if (!always && !fs.existsSync(p)) return;
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, buf);
  };

  const originalPng = (await sharp(original).metadata()).format === "png" ? original : await sharp(original).png().toBuffer();
  fs.mkdirSync(path.join(dir, "ebook"), { recursive: true });
  fs.writeFileSync(path.join(dir, "ebook/cover-front-original.png"), originalPng);
  for (const stale of ["ebook/cover-front-original-before-pull.png", "ebook/cover-front-original-OLD-TITLE.png", "ebook/cover-front-original.jpg"]) {
    fs.rmSync(path.join(dir, stale), { force: true });
  }
  put("UPLOAD-2-COVER.jpg", kdpEbook);
  put("ebook/cover-front-kdp.jpg", kdpEbook, true);
  put("UPLOAD-3-PAPERBACK-FRONT-ONLY.jpg", pbFront);
  put("paperback/cover-front-300dpi.jpg", pbFront, true);
  put("UPLOAD-4-HARDCOVER-FRONT-ONLY.jpg", hcFront);
  put("hardcover/cover-front-board-300dpi.jpg", hcFront);
  put("ebook/cover-front-300dpi.jpg", pbFront, false);
  put("COVERS/1-DIGITAL-KDP-and-D2D.jpg", kdpEbook);
  put("COVERS/2-PAPERBACK-FRONT.jpg", pbFront);
  put("COVERS/3-HARDCOVER-FRONT.jpg", hcFront);
  put("COVER-D2D-1600x2400.jpg", d2dEbook);
  put("d2d/cover-front-1600x2400.jpg", d2dEbook);
  if (full || fs.existsSync(path.join(dir, "COVERS-ALL-SIZES"))) {
    put("COVERS-ALL-SIZES/00-ORIGINAL-UNTOUCHED.png", originalPng, true);
    put("COVERS-ALL-SIZES/01-KDP-EBOOK-1600x2560.jpg", kdpEbook, true);
    put("COVERS-ALL-SIZES/02-D2D-EBOOK-1600x2400.jpg", d2dEbook, true);
    put("COVERS-ALL-SIZES/03-PAPERBACK-FRONT-1800x2700.jpg", pbFront, true);
    put("COVERS-ALL-SIZES/04-HARDCOVER-FRONT-BOARD.jpg", hcFront, true);
  }
  // kdp-pack style: cover files at the folder root
  put("cover-front-kdp.jpg", kdpEbook, false);
  put("cover-front-300dpi.jpg", pbFront, false);
  if (fs.existsSync(path.join(dir, "cover-front-original.png"))) fs.writeFileSync(path.join(dir, "cover-front-original.png"), original);
  for (const sub of ["ebook", "paperback"]) {
    const p = path.join(dir, sub, "cover-front-original.png");
    if (sub !== "ebook" && fs.existsSync(p)) fs.writeFileSync(p, original);
  }
}

async function buildHardcoverWrap(dir: string, title: string, original: Buffer, pages: number) {
  const { HARDCOVER_6X9: H } = await import("../server/kdpCoverArt.ts");
  const inPx = (n: number) => Math.round(n * 300);
  const r3 = (n: number) => Number(n.toFixed(3));
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const trunc = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + "…");
  const spineIn = r3(pages * 0.002252 + H.spineExtra);
  const widthIn = r3(2 * H.wrap + 2 * H.boardW + spineIn);
  const heightIn = r3(2 * H.wrap + H.boardH);
  const widthPx = inPx(widthIn);
  const heightPx = inPx(heightIn);
  const wrapPx = inPx(H.wrap);
  const boardWPx = inPx(H.boardW);
  const boardHPx = inPx(H.boardH);
  const spinePx = Math.max(10, inPx(spineIn));
  const backW = wrapPx + boardWPx;
  const frontW = boardWPx + wrapPx;
  const front = await sharp(original)
    .rotate()
    .removeAlpha()
    .resize(frontW, heightPx, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .modulate({ brightness: 1.02, saturation: 1.06 })
    .linear(1.04, -4)
    .sharpen({ sigma: 0.85, m1: 0.55, m2: 0.35 })
    .png()
    .toBuffer();
  const textX = wrapPx + boardWPx / 2;
  const textY0 = wrapPx + inPx(0.375) + Math.round(boardHPx * 0.22);
  const backSvg = `<svg width="${backW}" height="${heightPx}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#1a1a1e"/><text x="${textX}" y="${textY0}" fill="#f5f5f5" font-size="44" font-family="Georgia, serif" text-anchor="middle">${esc(trunc(title, 34))}</text><text x="${textX}" y="${textY0 + 48}" fill="#c8c8d0" font-size="28" font-family="Georgia, serif" text-anchor="middle">EbookGamez</text></svg>`;
  const fontSize = Math.min(22, Math.max(11, Math.floor(spinePx * 0.38)));
  const spineSvg = `<svg width="${spinePx}" height="${heightPx}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#111114"/><text x="50%" y="50%" fill="#eeeeee" font-size="${fontSize}" font-family="Georgia, serif" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 ${spinePx / 2} ${heightPx / 2})">${esc(trunc(title, 36))}</text></svg>`;
  const png = await sharp({ create: { width: widthPx, height: heightPx, channels: 3, background: { r: 17, g: 17, b: 20 } } })
    .composite([
      { input: await sharp(Buffer.from(backSvg)).png().toBuffer(), left: 0, top: 0 },
      { input: await sharp(Buffer.from(spineSvg)).png().toBuffer(), left: backW, top: 0 },
      { input: front, left: backW + spinePx, top: 0 },
    ])
    .png()
    .toBuffer();
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([widthIn * 72, heightIn * 72]);
  page.drawImage(await pdf.embedPng(png), { x: 0, y: 0, width: widthIn * 72, height: heightIn * 72 });
  return { buf: Buffer.from(await pdf.save()), widthIn, heightIn };
}

/** Same picture re-saved (different bytes) counts as the same cover. */
async function looksSame(a: Buffer, b: Buffer): Promise<boolean> {
  const tiny = (buf: Buffer) => sharp(buf).removeAlpha().resize(48, 72, { fit: "fill" }).greyscale().raw().toBuffer();
  const [x, y] = await Promise.all([tiny(a), tiny(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff += Math.abs(x[i] - y[i]);
  return diff / x.length < 6;
}

async function epubTitle(file: string): Promise<string> {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const opf = Object.keys(zip.files).find((f) => f.endsWith(".opf"));
  const xml = opf ? await zip.files[opf].async("string") : "";
  return (xml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/)?.[1] || "").replace(/&amp;/g, "&").replace(/&apos;|&#39;/g, "'").trim();
}

// ---------- phase: prep ----------
async function phasePrep() {
  const { generateDistributionEpub, validateDistributionEpub } = await import("../server/epubGenerator.ts");
  const { loadCoverBuffer } = await import("../server/bookExportPack.ts");
  const { createPdfFromContent } = await import("../server/contentStudio.ts");

  const startedAt = new Date().toISOString();
  const folders = listPacketFolders();
  const ids = [...new Set(folders.map((f) => f.id))].filter((i) => !ONLY_IDS || ONLY_IDS.has(i));
  const books = await loadRenamedBooks(ids);
  const jobs: FolderJob[] = [];

  for (const job of folderPlan(folders, books)) {
    const b = books.get(job.id)!;
    let dir = path.join(TMP, job.root, job.oldName);
    // Skip folders that already match the new title everywhere.
    const textFiles = walkFiles(dir).filter((p) => /\.(txt|csv|md)$/i.test(p));
    const hasOld = textFiles.some((p) => hasOldTitle(p, b));
    const up1 = path.join(dir, "UPLOAD-1-MANUSCRIPT.epub");
    const epubOld = fs.existsSync(up1) && norm(await epubTitle(up1)) !== norm(b.newTitle);
    const current = await loadCoverBuffer(b.coverUrl);
    const packetOrig = ["COVERS-ALL-SIZES/00-ORIGINAL-UNTOUCHED.png", "ebook/cover-front-original.png"]
      .map((r) => path.join(dir, r))
      .find((p) => fs.existsSync(p));
    const coverOld = Boolean(current && packetOrig && !(await looksSame(fs.readFileSync(packetOrig), current)));
    if (!hasOld && !epubOld && !coverOld && job.oldName === job.newName) {
      console.log(`= ${job.root}/${job.oldName} already up to date`);
      continue;
    }
    console.log(
      `\n#${b.id} ${job.root}/${job.oldName}${job.newName !== job.oldName ? ` → ${job.newName}` : ""}` +
        `  [${[hasOld && "old title in text", epubOld && "old EPUB", coverOld && "old cover"].filter(Boolean).join(", ")}]`,
    );
    if (DRY) {
      const changes: string[] = [];
      for (const p of textFiles) rewriteText(p, b, [[job.oldName, job.newName]], changes);
      console.log(changes.join("\n") || "    (no text changes)");
      jobs.push(job);
      continue;
    }

    // 1. backup (first backup wins so re-runs never overwrite the true "before")
    const backup = path.join(BACKUP_ROOT, job.root, job.oldName);
    if (!fs.existsSync(backup)) fs.cpSync(dir, backup, { recursive: true });

    // 2. rename folder
    if (job.newName !== job.oldName) {
      const dest = path.join(TMP, job.root, job.newName);
      try {
        fs.renameSync(dir, dest);
      } catch {
        fs.cpSync(dir, dest, { recursive: true });
        fs.rmSync(dir, { recursive: true, force: true });
      }
      dir = dest;
    }

    // 3. text: paste sheets, listings, README, pack-level lists
    const pairs: [string, string][] = [[job.oldName, job.newName]];
    const changes: string[] = [];
    for (const p of walkFiles(dir).filter((f) => /\.(txt|csv|md)$/i.test(f))) rewriteText(p, b, pairs, changes);
    for (const p of walkFiles(path.join(TMP, job.root), false).filter((f) => /\.(txt|csv|md)$/i.test(f))) rewriteText(p, b, pairs, changes);
    console.log(`  text lines updated: ${changes.length}`);

    // 4. rename files that carry the old slug
    for (const p of walkFiles(dir)) {
      let name = path.basename(p);
      for (const [from, to] of slugPairs(b)) name = name.split(from).join(to);
      if (name !== path.basename(p)) fs.renameSync(p, path.join(path.dirname(p), name));
    }

    // 5. EPUB (new title in OPF, title page, TOC) → every .epub slot in the folder
    const epub = await generateDistributionEpub(b.id);
    const epubIssues = await validateDistributionEpub(epub);
    const epubSlots = walkFiles(dir).filter((p) => p.endsWith(".epub") && !p.includes(`${path.sep}print-ready${path.sep}`));
    if (PRINT_ROOTS.has(job.root)) epubSlots.push(path.join(dir, "UPLOAD-1-MANUSCRIPT.epub"));
    for (const slot of new Set(epubSlots)) fs.writeFileSync(slot, epub);
    console.log(`  EPUB ${Math.round(epub.length / 1024)}KB → ${new Set(epubSlots).size} slot(s); validation: ${epubIssues.length ? epubIssues.join("; ") : "OK"}`);

    // 6. cover from the book's CURRENT cover (stretch + polish, no crop, no blur)
    const original = await loadCoverBuffer(b.coverUrl);
    if (!original) throw new Error(`#${b.id}: could not load current cover ${b.coverUrl}`);
    await writeCoverSet(dir, job.root, original);
    for (const p of walkFiles(dir).filter((f) => /cover-wrap-PREVIEW\.jpg$/i.test(f))) fs.rmSync(p, { force: true });
    for (const d of ["paperback/_old-framed-wraps", "hardcover/_old-framed-wraps"]) fs.rmSync(path.join(dir, d), { recursive: true, force: true });
    console.log(`  covers rebuilt from ${b.coverUrl}`);

    // 7. packs without print-ready/: plain interior PDF
    if (!PRINT_ROOTS.has(job.root)) {
      const interiors = walkFiles(dir).filter((p) => /interior\.pdf$/i.test(p));
      if (interiors.length) {
        const pdfUrl = await createPdfFromContent(b.newTitle, b.content);
        const generated = path.join(process.cwd(), pdfUrl.replace(/^\//, ""));
        for (const p of interiors) fs.copyFileSync(generated, p);
        console.log(`  interior PDF regenerated (${interiors.length} slot(s))`);
      }
    }
    const docx = walkFiles(dir).filter((p) => p.endsWith(".docx"));
    if (docx.length) console.log(`  !! DOCX still has the old title (not regenerated): ${docx.map((p) => path.relative(dir, p)).join(", ")}`);

    if (REUPLOAD_IDS.has(b.id)) writeReuploadNote(dir, b);
    jobs.push({ ...job });
  }

  if (DRY) {
    console.log(`\n[dry] ${jobs.length} folder(s) would be refreshed.`);
    return;
  }
  fs.writeFileSync(STATE_FILE, JSON.stringify({ at: startedAt, jobs, reupload: [...REUPLOAD_IDS] }, null, 2));
  const printJobs = jobs.filter((j) => PRINT_ROOTS.has(j.root));
  console.log(`\nPrepared ${jobs.length} folder(s). Next:`);
  if (printJobs.length) {
    console.log(
      `  npx tsx script/build-kdp-print-ready-47.ts --groups=${[...new Set(printJobs.map((j) => j.root))].join(",")} --only=${printJobs.map((j) => j.newName).join(",")}`,
    );
  }
  console.log("  node script/run-tsx.mjs script/refresh-renamed-kdp-packets.ts --phase=finish");
}

function writeReuploadNote(dir: string, b: Book) {
  fs.writeFileSync(
    path.join(dir, "RE-UPLOAD-AS-NEW-BOOK.txt"),
    [
      `RE-UPLOAD AS A NEW BOOK — "${b.newTitle}"`,
      "=".repeat(60),
      "",
      `Old title on KDP / Draft2Digital: ${b.oldTitles.join(" / ")}`,
      `New title:                        ${b.newTitle}`,
      `Draft ID:                         ${b.id}`,
      "",
      "Amazon and D2D do not let you change the title of a published book, so:",
      "",
      "1. KDP: Bookshelf → old title → \"…\" → Unpublish (ebook, and paperback/hardcover if you made them).",
      "   After it shows Unpublished/Archived, create a NEW Kindle eBook (do not reuse the old one).",
      "2. Draft2Digital: My Books → old title → Unpublish from all stores (then Delete if you want).",
      "   Then Add New Book.",
      "3. Use ONLY the files in THIS folder — every one was rebuilt with the new title:",
      "     UPLOAD-1-MANUSCRIPT.epub           → Manuscript (KDP + D2D)",
      "     UPLOAD-2-COVER.jpg                 → KDP ebook cover (1600×2560)",
      "     COVER-D2D-1600x2400.jpg            → D2D cover",
      "     print-ready/KDP-INTERIOR-6x9.pdf   → Paperback / hardcover manuscript",
      "     print-ready/KDP-PAPERBACK-WRAP.pdf → Paperback cover",
      "     UPLOAD-5H-HARDCOVER-WRAP.pdf       → Hardcover cover (if eligible)",
      "4. Paste fields from KDP-PASTE-ALL.txt (KDP) and D2D-PASTE-ALL.txt (D2D).",
      "5. Do not reuse an ISBN from the old paperback/hardcover — take a new free KDP ISBN.",
      "",
    ].join("\n"),
    "utf8",
  );
  console.log("  wrote RE-UPLOAD-AS-NEW-BOOK.txt");
}

// ---------- phase: finish ----------
async function phaseFinish() {
  const { validateDistributionEpub } = await import("../server/epubGenerator.ts");
  const { assessDraftPackQuality } = await import("../server/crossPlatformQuality.ts");
  if (!fs.existsSync(STATE_FILE)) throw new Error("run --phase=prep first");
  const state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as { at: string; jobs: FolderJob[]; reupload?: number[] };
  const prepAt = new Date(state.at).getTime();
  const ids = [...new Set(state.jobs.map((j) => j.id))];
  const books = await loadRenamedBooks(ids);
  const report: string[] = ["RENAMED BOOKS — KDP / D2D PACKET REFRESH", `Run: ${new Date().toISOString()}`, ""];
  let problems = 0;

  for (const job of state.jobs) {
    const b = books.get(job.id)!;
    const dir = path.join(TMP, job.root, job.newName);
    const lines: string[] = [];
    const issue = (s: string) => {
      lines.push(`  !! ${s}`);
      problems++;
    };

    if (PRINT_ROOTS.has(job.root)) {
      const pr = path.join(dir, "print-ready");
      const interior = path.join(pr, "KDP-INTERIOR-6x9.pdf");
      if (!fs.existsSync(interior) || fs.statSync(interior).mtimeMs < prepAt) {
        issue("print-ready/KDP-INTERIOR-6x9.pdf was not rebuilt — run build-kdp-print-ready-47 first");
      } else {
        const pages = (await PDFDocument.load(fs.readFileSync(interior))).getPageCount();
        const interiorSlots = [
          "UPLOAD-1H-MANUSCRIPT-6x9.pdf",
          "paperback/MANUSCRIPT.pdf",
          "hardcover/MANUSCRIPT.pdf",
          "paperback/interior-6x9.pdf",
          "paperback/interior.pdf",
          ...walkFiles(dir).filter((p) => /paperback[\\/].+-interior-6x9\.pdf$/i.test(p)).map((p) => path.relative(dir, p)),
        ];
        let n = 0;
        for (const rel of new Set(interiorSlots)) {
          if (fs.existsSync(path.join(dir, rel))) {
            fs.copyFileSync(interior, path.join(dir, rel));
            n++;
          }
        }
        lines.push(`  interior: ${pages} pages → ${n} slot(s)`);

        const pbWrap = path.join(pr, "KDP-PAPERBACK-WRAP.pdf");
        if (fs.existsSync(pbWrap) && fs.statSync(pbWrap).mtimeMs >= prepAt) {
          for (const rel of ["UPLOAD-5-PRINT-WRAP.pdf", "paperback/cover-wrap-print-ready.pdf"]) {
            const p = path.join(dir, rel);
            if (fs.existsSync(p) || rel.startsWith("paperback/")) fs.copyFileSync(pbWrap, p);
          }
          lines.push("  paperback wrap: updated");
        } else issue("paperback wrap not rebuilt (check page count / print-ready/PRINT-SPECS.txt)");

        const hcSlots = ["UPLOAD-5H-HARDCOVER-WRAP.pdf", "hardcover/cover-wrap-hardcover-print-ready.pdf", "hardcover/cover-wrap-print-ready.pdf"];
        if (pages >= 75 && pages <= 550) {
          const original = fs.readFileSync(path.join(dir, "ebook/cover-front-original.png"));
          const wrap = await buildHardcoverWrap(dir, b.newTitle, original, pages);
          for (const rel of hcSlots) {
            const p = path.join(dir, rel);
            if (fs.existsSync(p) || rel === "hardcover/cover-wrap-hardcover-print-ready.pdf") {
              fs.mkdirSync(path.dirname(p), { recursive: true });
              fs.writeFileSync(p, wrap.buf);
            }
          }
          lines.push(`  hardcover wrap: ${wrap.widthIn}x${wrap.heightIn} in`);
          fs.writeFileSync(
            path.join(dir, "COVER-DIMENSIONS.txt"),
            [
              "COVER POLICY: stretch + polish ONLY — no blur, no crop pads",
              "===========================================================",
              "KDP ebook 1600×2560 | D2D 1600×2400 | PB 1800×2700 | HC board full stretch",
              `HC wrap ${wrap.widthIn}x${wrap.heightIn} in (${pages} pp) — front is full stretch, no blur`,
              "",
            ].join("\n"),
            "utf8",
          );
        } else {
          for (const rel of hcSlots) fs.rmSync(path.join(dir, rel), { force: true });
          lines.push(`  hardcover: not eligible at ${pages} pages (old wraps removed)`);
        }
      }
    }

    // Validation
    const up1 = path.join(dir, "UPLOAD-1-MANUSCRIPT.epub");
    const epubFile = fs.existsSync(up1) ? up1 : walkFiles(dir).find((p) => p.endsWith(".epub"));
    if (epubFile) {
      const t = await epubTitle(epubFile);
      const v = await validateDistributionEpub(fs.readFileSync(epubFile));
      if (norm(t) !== norm(b.newTitle)) issue(`EPUB title is "${t}"`);
      if (v.length) issue(`EPUB validation: ${v.join("; ")}`);
      else lines.push(`  EPUB: "${t}" — valid`);
    } else issue("no EPUB in folder");
    const leftovers = walkFiles(dir)
      .filter((p) => /\.(txt|csv|md)$/i.test(p) && !p.endsWith("RE-UPLOAD-AS-NEW-BOOK.txt"))
      .filter((p) => hasOldTitle(p, b));
    if (leftovers.length) issue(`old title still in: ${leftovers.map((p) => path.relative(dir, p)).join(", ")}`);
    const stale = walkFiles(dir).filter(
      (p) => /\.(pdf|jpg|png|epub)$/i.test(p) && fs.statSync(p).mtimeMs < prepAt - 60_000,
    );
    if (stale.length) lines.push(`  note: ${stale.length} older file(s) left as-is: ${stale.map((p) => path.relative(dir, p)).join(", ")}`);

    report.push(`#${b.id} ${b.newTitle}  (was: ${b.oldTitles.join(" / ")})`, `  folder: ${job.root}/${job.newName}`, ...lines, "");
    console.log(`#${b.id} ${job.root}/${job.newName}\n${lines.join("\n")}`);
  }

  // Pack-quality once per book
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const { rows } = await pool.query(
    `select id, title, topic, genre, content, outline, cover_url as "coverUrl", background_url as "backgroundUrl", description, status from draft_ebooks where id = any($1)`,
    [ids],
  );
  await pool.end();
  report.push("PACK QUALITY (assessDraftPackQuality)");
  for (const r of rows) {
    const q = await assessDraftPackQuality(r);
    report.push(`  #${r.id} ${q.pass ? "PASS" : "FAIL"}${q.blockers.length ? " — " + q.blockers.join("; ") : ""}`);
    if (!q.pass) problems++;
  }
  if (state.reupload?.length) report.push("", `RE-UPLOAD AS NEW BOOK: ${state.reupload.map((i) => `#${i}`).join(", ")} — see RE-UPLOAD-AS-NEW-BOOK.txt in its folder`);
  fs.writeFileSync(REPORT_FILE, report.join("\n") + "\n", "utf8");
  console.log(`\n${problems ? `${problems} problem(s)` : "All refreshed packets check out"} — report: ${path.relative(process.cwd(), REPORT_FILE)}`);
  process.exit(problems ? 1 : 0);
}

// ---------- phase: waiting ----------
/** Mark packets whose book is still in the Title Adjustments Queue (do not upload under the current title yet). */
async function phaseWaiting() {
  const { loadTitleAuditStore } = await import("../server/titleAudit.ts");
  const { isKdpTitleProblem } = await import("../shared/titleReminderMatch.ts");
  const store = await loadTitleAuditStore();
  const dismissed = new Set(store?.dismissedDraftIds || []);
  const active = new Map((store?.items || []).filter((i) => !dismissed.has(i.draftId)).map((i) => [i.draftId, i]));
  const FILE = "WAITING-FOR-NEW-TITLE.txt";
  let marked = 0;
  let cleared = 0;
  const summary: string[] = [];
  for (const f of listPacketFolders()) {
    const p = path.join(TMP, f.root, f.name, FILE);
    const rem = active.get(f.id);
    if (!rem) {
      if (fs.existsSync(p)) {
        if (!DRY) fs.rmSync(p);
        cleared++;
      }
      continue;
    }
    const kind = isKdpTitleProblem(rem) ? "KDP problem (Amazon may reject or flag this title)" : "title match found online";
    summary.push(`#${f.id} ${rem.title}  —  ${kind}  —  ${f.root}/${f.name}`);
    if (!DRY) {
      fs.writeFileSync(
        p,
        [
          "WAITING FOR A NEW TITLE — do not upload this book yet",
          "=====================================================",
          "",
          `Book:    #${f.id} ${rem.title}`,
          `Problem: ${kind}`,
          `Why:     ${rem.reason}`,
          "",
          "This book is in Cover Review → Title Adjustments Queue.",
          "Pick a new title there (or click \"Keep Title\" if it is fine), then refresh this packet:",
          "  node script/run-tsx.mjs script/refresh-renamed-kdp-packets.ts --phase=prep",
          "",
        ].join("\n"),
        "utf8",
      );
    }
    marked++;
  }
  fs.writeFileSync(
    path.join(TMP, "KDP-WAITING-FOR-NEW-TITLES.txt"),
    ["KDP / D2D PACKETS WAITING FOR A NEW TITLE", `Run: ${new Date().toISOString()}`, "", ...summary, ""].join("\n"),
    "utf8",
  );
  console.log(summary.join("\n"));
  console.log(`\n${DRY ? "[dry] " : ""}marked ${marked} packet folder(s), cleared ${cleared} — list: tmp/KDP-WAITING-FOR-NEW-TITLES.txt`);
}

const run = PHASE === "lists" ? phaseLists : PHASE === "finish" ? phaseFinish : PHASE === "waiting" ? phaseWaiting : phasePrep;
run()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
