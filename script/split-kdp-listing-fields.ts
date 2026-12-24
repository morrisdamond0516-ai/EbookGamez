/**
 * Split each book's kdp-listing.txt into obvious paste files:
 *   DESCRIPTION-ONLY.txt
 *   KEYWORDS-ONLY.txt
 *   CATEGORIES-ONLY.txt
 *   KDP-PASTE-ALL.txt  (one screen checklist)
 *
 *   npx tsx script/split-kdp-listing-fields.ts tmp/kdp-kids-upload-now
 *   npx tsx script/split-kdp-listing-fields.ts tmp/kdp-upload-now
 */
import fs from "fs";
import path from "path";

const root = path.resolve(process.argv[2] || "tmp/kdp-kids-upload-now");

function section(text: string, start: string, endMarkers: string[]): string {
  const i = text.indexOf(start);
  if (i < 0) return "";
  let rest = text.slice(i + start.length);
  let end = rest.length;
  for (const m of endMarkers) {
    const j = rest.indexOf(m);
    if (j >= 0 && j < end) end = j;
  }
  return rest.slice(0, end).trim();
}

const dirs = fs
  .readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && /^\d{2}-/.test(d.name))
  .map((d) => d.name)
  .sort();

let n = 0;
for (const name of dirs) {
  const folder = path.join(root, name);
  const listingPath = path.join(folder, "kdp-listing.txt");
  if (!fs.existsSync(listingPath)) continue;
  const listing = fs.readFileSync(listingPath, "utf8");

  const title = (listing.match(/^Title:\s*(.+)$/m) || [])[1]?.trim() || name;
  const author = (listing.match(/^Author:\s*(.+)$/m) || [])[1]?.trim() || "EbookGamez";
  const audience = (listing.match(/^PRIMARY AUDIENCE:\s*(.+)$/m) || [])[1]?.trim() || "";
  const age = (listing.match(/^READING AGE \(FROM–TO\):\s*(.+)$/m) || [])[1]?.trim() || "";
  const explicit = (listing.match(/^SEXUALLY EXPLICIT CONTENT:\s*(.+)$/m) || [])[1]?.trim() || "No";
  const price = (listing.match(/^Suggested ebook price:\s*(.+)$/m) || [])[1]?.trim() || "";

  const description = section(listing, "DESCRIPTION:", ["CATEGORIES:", "7 KEYWORDS:", "Suggested ebook"]);
  const categoriesBlock = section(listing, "CATEGORIES:", ["7 KEYWORDS:", "Suggested ebook"]);
  const keywordsBlock = section(listing, "7 KEYWORDS:", ["Suggested ebook", "AI-generated"]);

  const keywords = [...keywordsBlock.matchAll(/^\d+\.\s*(.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);
  const categories = [...categoriesBlock.matchAll(/^\d+\.\s*(.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);

  fs.writeFileSync(path.join(folder, "DESCRIPTION-ONLY.txt"), description + "\n", "utf8");
  fs.writeFileSync(
    path.join(folder, "KEYWORDS-ONLY.txt"),
    [
      "Paste these 7 keywords into KDP (one per keyword box):",
      "",
      ...keywords.map((k, i) => `${i + 1}. ${k}`),
      "",
      "OR copy as comma-separated:",
      keywords.join(", "),
      "",
    ].join("\n"),
    "utf8",
  );
  fs.writeFileSync(
    path.join(folder, "CATEGORIES-ONLY.txt"),
    [
      "Browse/search these categories in KDP (pick up to 3):",
      "",
      ...categories.map((c, i) => `${i + 1}. ${c}`),
      "",
    ].join("\n"),
    "utf8",
  );

  fs.writeFileSync(
    path.join(folder, "KDP-PASTE-ALL.txt"),
    [
      `KDP PASTE SHEET — ${title}`,
      "==============================",
      "",
      "FILES TO UPLOAD:",
      "  Manuscript → UPLOAD-1-MANUSCRIPT.epub",
      "  Cover      → UPLOAD-2-COVER.jpg",
      "",
      `Title: ${title}`,
      `Author: ${author}`,
      `Sexually explicit: ${explicit}`,
      `Primary audience: ${audience}`,
      `Reading age: ${age}`,
      `Price: ${price}`,
      "DRM: Yes",
      "Royalty: 70%",
      "AI-generated text: YES — disclose",
      "AI-generated images: YES — disclose",
      "",
      "--- DESCRIPTION (paste into KDP description box) ---",
      description,
      "",
      "--- 7 KEYWORDS (one per KDP keyword field) ---",
      ...keywords.map((k, i) => `${i + 1}. ${k}`),
      "",
      "--- CATEGORIES (choose in KDP browser) ---",
      ...categories.map((c, i) => `${i + 1}. ${c}`),
      "",
      "Also see: DESCRIPTION-ONLY.txt | KEYWORDS-ONLY.txt | CATEGORIES-ONLY.txt",
      "",
    ].join("\n"),
    "utf8",
  );

  // Point README at the paste sheet
  const readme = path.join(folder, "README.txt");
  if (fs.existsSync(readme)) {
    let r = fs.readFileSync(readme, "utf8");
    if (!r.includes("KDP-PASTE-ALL.txt")) {
      r =
        r.trimEnd() +
        "\n\nALL FORM FIELDS (description + keywords + categories):\n  Open KDP-PASTE-ALL.txt\n  Or KEYWORDS-ONLY.txt / DESCRIPTION-ONLY.txt / CATEGORIES-ONLY.txt\n";
      fs.writeFileSync(readme, r, "utf8");
    }
  }

  console.log(
    name,
    `keywords=${keywords.length}`,
    keywords.length === 7 ? "OK" : "NEED 7",
  );
  n++;
}

// Refresh START-HERE
fs.writeFileSync(
  path.join(root, "START-HERE.txt"),
  [
    "START HERE — WHAT TO UPLOAD TO KDP",
    "==================================",
    "",
    "For EACH numbered book folder:",
    "",
    "  UPLOAD FILES",
    "    UPLOAD-1-MANUSCRIPT.epub  → Manuscript slot",
    "    UPLOAD-2-COVER.jpg        → Cover image slot",
    "",
    "  FORM FIELDS (open these text files)",
    "    KDP-PASTE-ALL.txt         → everything on one page",
    "    DESCRIPTION-ONLY.txt      → book description",
    "    KEYWORDS-ONLY.txt         → the 7 keywords",
    "    CATEGORIES-ONLY.txt       → category paths",
    "    kdp-listing.txt           → full original listing",
    "",
    "If you only opened DESCRIPTION-ONLY.txt, you will NOT see keywords.",
    "Keywords are in KEYWORDS-ONLY.txt and KDP-PASTE-ALL.txt.",
    "",
  ].join("\n"),
  "utf8",
);

console.log(`\nUpdated ${n} books in ${root}`);
