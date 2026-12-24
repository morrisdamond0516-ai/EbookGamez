/**
 * Add unmistakable KDP upload filenames into each book folder:
 *   UPLOAD-1-MANUSCRIPT.epub
 *   UPLOAD-2-COVER.jpg
 * plus START-HERE.txt at pack root.
 *
 *   npx tsx script/label-kdp-upload-files.ts tmp/kdp-kids-upload-now
 *   npx tsx script/label-kdp-upload-files.ts tmp/kdp-upload-now
 */
import fs from "fs";
import path from "path";

const root = path.resolve(process.argv[2] || "tmp/kdp-kids-upload-now");
if (!fs.existsSync(root)) {
  console.error("Missing:", root);
  process.exit(1);
}

const startHere = [
  "START HERE — WHAT TO UPLOAD TO KDP",
  "==================================",
  "",
  "Open each numbered book folder (01-, 02-, …).",
  "Inside that folder you only need TWO upload files:",
  "",
  "  UPLOAD-1-MANUSCRIPT.epub   ← KDP “Manuscript” / ebook content slot",
  "  UPLOAD-2-COVER.jpg         ← KDP “Cover / book cover image” slot",
  "",
  "Also open kdp-listing.txt in the same folder for title, ages, description,",
  "categories, and keywords to paste into the KDP form.",
  "",
  "IGNORE for Kindle upload (extras / reference only):",
  "  cover-front-original.png",
  "  cover-front-300dpi.jpg     (paperback front helper — not the Kindle cover)",
  "  COVER-DIMENSIONS.txt",
  "  ebook/*.epub under the ebook/ subfolder (same file as UPLOAD-1)",
  "",
  "Rules:",
  "  • Manuscript and cover are SEPARATE uploads",
  "  • Do not put website URLs in the Author field",
  "  • Kids pack: Audience = Children, use the ages in that book’s listing",
  "  • Adult fiction pack: Audience = Adult, ages 18–100",
  "",
].join("\n");

fs.writeFileSync(path.join(root, "START-HERE.txt"), startHere, "utf8");

const dirs = fs
  .readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && /^\d{2}-/.test(d.name))
  .map((d) => d.name)
  .sort();

let ok = 0;
for (const name of dirs) {
  const folder = path.join(root, name);
  const ebookDir = path.join(folder, "ebook");
  if (!fs.existsSync(ebookDir)) {
    console.log("skip (no ebook/)", name);
    continue;
  }
  const files = fs.readdirSync(ebookDir);
  const epub = files.find((f) => f.toLowerCase().endsWith(".epub"));
  const cover = files.find((f) => /^cover-front-kdp\.jpg$/i.test(f));
  if (!epub || !cover) {
    console.log("skip missing files", name, { epub, cover });
    continue;
  }

  fs.copyFileSync(path.join(ebookDir, epub), path.join(folder, "UPLOAD-1-MANUSCRIPT.epub"));
  fs.copyFileSync(path.join(ebookDir, cover), path.join(folder, "UPLOAD-2-COVER.jpg"));

  fs.writeFileSync(
    path.join(folder, "UPLOAD-THIS-BOOK.txt"),
    [
      `BOOK FOLDER: ${name}`,
      "",
      "Upload these TWO files to KDP:",
      "  1) UPLOAD-1-MANUSCRIPT.epub  → Manuscript",
      "  2) UPLOAD-2-COVER.jpg        → Book cover image",
      "",
      "Paste form fields from: kdp-listing.txt",
      "",
      "Do NOT upload cover-front-original.png or cover-front-300dpi.jpg as the Kindle cover.",
      "",
    ].join("\n"),
    "utf8",
  );

  // Refresh README pointer
  const readmePath = path.join(folder, "README.txt");
  const tip = [
    "",
    "EASIEST PATH:",
    "  Use UPLOAD-1-MANUSCRIPT.epub and UPLOAD-2-COVER.jpg in THIS folder.",
    "",
  ].join("\n");
  if (fs.existsSync(readmePath)) {
    let r = fs.readFileSync(readmePath, "utf8");
    if (!r.includes("UPLOAD-1-MANUSCRIPT")) r = r.trimEnd() + tip;
    fs.writeFileSync(readmePath, r, "utf8");
  }

  console.log("labeled", name);
  ok++;
}

console.log(`\nLabeled ${ok} books in ${root}`);
console.log("Open START-HERE.txt first.");
