/**
 * Refresh ONE book in tmp/kdp-upload-now after the admin renamed it (title + cover decided in Cover Review).
 *
 *   node script/run-tsx.mjs script/refresh-kdp-book-title.ts --index=1 --draft=630 --old="The Bookshop on Maple Street: A Small-Town Romance"
 *
 * Does (local files only, no AI calls):
 *   1. renames the folder to the new slug
 *   2. replaces the old title / old slug / old keyword in the paste sheets, README, and pack-level lists
 *   3. regenerates the EPUB (new title in OPF + heading) and the paperback interior.pdf
 *   4. removes the saved cover-front-original.png so the NEXT step rebuilds from the draft's current cover:
 *        node script/run-tsx.mjs script/rebuild-kdp-covers-all-formats.ts --only=<index>
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { eq } from "drizzle-orm";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { generateDistributionEpub, validateEpubOpf } from "../server/epubGenerator.ts";
import { createPdfFromContent } from "../server/contentStudio.ts";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const INDEX = Number(arg("index"));
const DRAFT = Number(arg("draft"));
// Titles with spaces get split by PowerShell, so the old title can come from the OLD_TITLE env var.
const OLD_TITLE = process.env.OLD_TITLE || arg("old") || "";
if (!INDEX || !DRAFT || !OLD_TITLE) throw new Error('usage: $env:OLD_TITLE="Old Title"; ... --index=N --draft=ID');

const ROOT = path.join(process.cwd(), "tmp", "kdp-upload-now");

function slugify(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 52);
}
function keywordBase(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 3).slice(0, 4).join(" ");
}
/** The pack's CSVs use a punctuation-free lowercase form (e.g. "the bookshop on maple street a small town romance"). */
function plain(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}
function replaceAllIn(file: string, pairs: [string, string][]): boolean {
  if (!fs.existsSync(file)) return false;
  const before = fs.readFileSync(file, "utf8");
  let after = before;
  for (const [from, to] of pairs) if (from) after = after.split(from).join(to);
  if (after !== before) {
    fs.writeFileSync(file, after, "utf8");
    return true;
  }
  return false;
}
async function pdfPages(p: string) {
  return (await PDFDocument.load(fs.readFileSync(p), { ignoreEncryption: true })).getPageCount();
}

async function main() {
  const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, DRAFT)).limit(1);
  if (!draft) throw new Error(`draft ${DRAFT} not found`);
  const title = draft.title;
  if (title === OLD_TITLE) throw new Error("draft title equals the old title — nothing to refresh");

  const prefix = String(INDEX).padStart(2, "0") + "-";
  const oldDirent = fs.readdirSync(ROOT, { withFileTypes: true }).find((d) => d.isDirectory() && d.name.startsWith(prefix));
  if (!oldDirent) throw new Error(`no folder starting ${prefix}`);
  const oldFolderName = oldDirent.name;
  const oldSlug = slugify(OLD_TITLE);
  const newSlug = slugify(title);
  const newFolderName = `${prefix}${newSlug}`;
  console.log(`Title:   "${OLD_TITLE}" -> "${title}"`);
  console.log(`Folder:  ${oldFolderName} -> ${newFolderName}`);

  // 1. rename folder
  let folder = path.join(ROOT, oldFolderName);
  if (oldFolderName !== newFolderName) {
    const dest = path.join(ROOT, newFolderName);
    try {
      fs.renameSync(folder, dest);
    } catch (e: any) {
      // Windows EPERM = something (Explorer/IDE preview) has the folder open. Copy instead, then try to remove the old one.
      console.log(`  rename blocked (${e?.code}); copying folder instead`);
      fs.cpSync(folder, dest, { recursive: true });
      try {
        fs.rmSync(folder, { recursive: true, force: true });
      } catch {
        console.log(`  !! could not delete the old folder (still open somewhere). Delete it by hand: ${folder}`);
      }
    }
    folder = dest;
  }

  // 2. text replacement (folder files + pack-level lists)
  const oldKw = `${keywordBase(OLD_TITLE)} novel`;
  const newKw = `${keywordBase(title)} novel`;
  const pairs: [string, string][] = [
    [OLD_TITLE, title],
    [oldFolderName, newFolderName],
    [oldSlug, newSlug],
    [oldKw, newKw],
    [plain(OLD_TITLE), plain(title)],
  ];
  const touched: string[] = [];
  const walk = (dir: string, deep: boolean) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (deep && !e.name.startsWith("_")) walk(p, deep);
      } else if (/\.(txt|csv|md)$/i.test(e.name)) {
        if (replaceAllIn(p, pairs)) touched.push(path.relative(ROOT, p));
      }
    }
  };
  walk(folder, true); // book folder (recursive)
  walk(ROOT, false); // pack-level files only
  console.log(`Text files updated: ${touched.length}`);
  for (const t of touched) console.log("  " + t);

  // 3a. EPUB
  const ebookDir = path.join(folder, "ebook");
  fs.mkdirSync(ebookDir, { recursive: true });
  const epub = await generateDistributionEpub(DRAFT);
  const zip = await JSZip.loadAsync(epub);
  const opf = (await zip.file("OEBPS/content.opf")?.async("string")) || "";
  const opfIssues = validateEpubOpf(opf);
  const titleOk = opf.includes(title.replace(/&/g, "&amp;").replace(/'/g, "'")) || opf.includes(title);
  console.log(`EPUB: ${Math.round(epub.length / 1024)}KB, opf issues: ${opfIssues.length ? opfIssues.join("; ") : "none"}, title in OPF: ${titleOk}`);
  for (const f of fs.readdirSync(ebookDir)) if (f.endsWith(".epub")) fs.unlinkSync(path.join(ebookDir, f));
  fs.writeFileSync(path.join(ebookDir, `${newSlug}.epub`), epub);
  fs.writeFileSync(path.join(folder, "UPLOAD-1-MANUSCRIPT.epub"), epub);

  // 3b. paperback interior
  const paperDir = path.join(folder, "paperback");
  fs.mkdirSync(paperDir, { recursive: true });
  const interiorPath = path.join(paperDir, "interior.pdf");
  const oldPages = fs.existsSync(interiorPath) ? await pdfPages(interiorPath) : null;
  const pdfUrl = await createPdfFromContent(title, draft.content || "");
  const generated = path.join(process.cwd(), pdfUrl.replace(/^\//, ""));
  const newPages = await pdfPages(generated);
  fs.copyFileSync(generated, interiorPath);
  console.log(`Interior PDF: old ${oldPages ?? "none"} pp -> new ${newPages} pp`);

  // 4. force the cover rebuild to use the draft's CURRENT cover
  const orig = path.join(ebookDir, "cover-front-original.png");
  if (fs.existsSync(orig)) {
    const keep = path.join(ebookDir, "cover-front-original-OLD-TITLE.png");
    fs.renameSync(orig, keep);
    console.log("Kept old cover source as ebook/cover-front-original-OLD-TITLE.png");
  }
  console.log("\nNext: node script/run-tsx.mjs script/rebuild-kdp-covers-all-formats.ts --only=" + INDEX);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
