/**
 * Write paste-ready listing sheets for the money-priority shortlist.
 * Does NOT export EPUB/covers (use export-kdp-pack / existing upload-now folders for files).
 *
 *   node script/run-tsx.mjs script/export-kdp-money-priority-sheets.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import {
  KDP_MONEY_PRIORITY,
  KDP_MONEY_QUALITY_HOLD,
  bisacForMoneyItem,
  formatMoneyPriorityD2dPaste,
} from "../shared/kdpMoneyPriority";

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

const outRoot = path.join(process.cwd(), "tmp", "kdp-money-priority");
fs.mkdirSync(outRoot, { recursive: true });

const indexLines: string[] = [
  "KDP MONEY PRIORITY — paste sheets",
  "Batch 2026-12-12: ranks 1–20 · Batch 2026-12-14: ranks 21–40",
  "Full guide: docs/kdp-money-priority.md",
  "",
];

let lastBatch = "";
for (const b of KDP_MONEY_PRIORITY) {
  if (b.batchDate !== lastBatch) {
    lastBatch = b.batchDate;
    indexLines.push("", `=== BATCH ${b.batchDate} ===`, "");
  }
  const title = b.listingTitle || b.title;
  const dir = path.join(outRoot, `${String(b.rank).padStart(2, "0")}-${slugify(title)}`);
  fs.mkdirSync(dir, { recursive: true });

  const sheet = `KDP / STORE PASTE SHEET — #${b.rank} ${title}
==============================
Money rank: ${b.rank} / ${KDP_MONEY_PRIORITY.length}
Batch date: ${b.batchDate}
Bucket: ${b.bucket}
Why this rank: ${b.moneyWhy}
Quality: ${b.qualityStatus} (${b.words} words)
Draft ID: ${b.draftId}
Catalog ID: ${b.catalogId ?? "n/a"}
${b.packFolder ? `Existing pack folder: ${b.packFolder}` : "Pack folder: export manuscript/cover via script/export-kdp-pack.ts --ids=" + (b.catalogId ?? "")}

FILES TO UPLOAD (KDP Kindle):
  Manuscript → EPUB (separate from cover)
  Cover      → front-only JPG 1600×2560+
Paperback: interior PDF + Cover Creator or wrap PDF (never ebook JPG as wrap)

--- CORE METADATA (all platforms) ---
Title: ${title}
${b.subtitle ? `Subtitle: ${b.subtitle}` : "Subtitle: (none)"}
Author / imprint: ${b.author}
Language: ${b.language}
Audience: ${b.primaryAudience}
Reading age: ${b.readingAgeFrom} to ${b.readingAgeTo}
Sexually explicit: ${b.sexuallyExplicit}
Formats: ${b.formats}
AI-generated text: YES — disclose
AI-generated images: ${b.aiImages ? "YES — disclose" : "NO"}
DRM (KDP suggest): ${b.drmSuggest ? "Yes" : "No"}
Royalty plan (KDP ebook): ${b.royaltyPlanEbook}

--- PRICING ---
EBOOK list price:      $${b.suggestPriceEbook}
PAPERBACK list price:  $${b.suggestPricePaperback}
(Adjust if KDP print minimum is higher; keep ebook in $2.99–$9.99 for 70% royalty.)

--- DESCRIPTION (paste) ---
${b.description}

--- 7 KEYWORDS (one per KDP slot) ---
${b.keywords.map((k, i) => `${i + 1}. ${k}`).join("\n")}

--- CATEGORIES (pick 2–3 in each store UI) ---
${b.categories.map((c, i) => `${i + 1}. ${c}`).join("\n")}

BISAC / other-store category hints:
${b.bisacHints.map((c, i) => `${i + 1}. ${c}`).join("\n")}

--- OTHER PLATFORMS ---
• Draft2Digital: open D2D-PASTE-ALL.txt in this folder (BISAC + channels)
${b.otherPlatformNotes.map((n) => `• ${n}`).join("\n")}
• Do not enroll in KDP Select if distributing wide on D2D

--- PRE-UPLOAD REQUIREMENTS ---
${b.preUploadRequirements.length ? b.preUploadRequirements.map((r) => `• ${r}`).join("\n") : "• None beyond standard KDP file separation"}

${
  b.requiredDisclaimer
    ? `--- REQUIRED DISCLAIMER (paste into manuscript FRONT MATTER) ---\n${b.requiredDisclaimer}\n`
    : ""
}
--- END ---
`;

  const bisac = bisacForMoneyItem(b);
  const d2d = formatMoneyPriorityD2dPaste(b);
  fs.writeFileSync(path.join(dir, "KDP-PASTE-ALL.txt"), sheet, "utf8");
  fs.writeFileSync(path.join(dir, "D2D-PASTE-ALL.txt"), d2d, "utf8");
  fs.writeFileSync(path.join(dir, "BISAC-D2D.txt"), bisac.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(dir, "DESCRIPTION-ONLY.txt"), b.description, "utf8");
  fs.writeFileSync(
    path.join(dir, "KEYWORDS-ONLY.txt"),
    b.keywords.map((k, i) => `${i + 1}. ${k}`).join("\n"),
    "utf8",
  );
  fs.writeFileSync(
    path.join(dir, "CATEGORIES-ONLY.txt"),
    b.categories.map((c, i) => `${i + 1}. ${c}`).join("\n"),
    "utf8",
  );

  indexLines.push(
    `${b.rank}. ${title}  [draft ${b.draftId}]  ebook $${b.suggestPriceEbook}  → ${path.relative(process.cwd(), dir)}`,
  );
}

indexLines.push("", "QUALITY HOLD (not packaged):");
for (const h of KDP_MONEY_QUALITY_HOLD) {
  indexLines.push(`- ${h.title} (draft ${h.draftId}): ${h.qualityFail}`);
}

fs.writeFileSync(path.join(outRoot, "MASTER-LIST.txt"), indexLines.join("\n"), "utf8");
const startHere = [
  "START HERE — MONEY PRIORITY KDP + D2D PACK",
  "=========================================",
  "",
  "Two quality-screened batches (do not mix ranking history):",
  "",
  "  BATCH 2026-12-12  → ranks 01–20  (how-to + first fiction cut)",
  "  BATCH 2026-12-14  → ranks 21–40  (romance/romantasy/thriller/fantasy/sci-fi)",
  "",
  "Each book folder has:",
  "  UPLOAD-1-MANUSCRIPT.epub / UPLOAD-2-COVER.jpg (when packs exported)",
  "  KDP-PASTE-ALL.txt",
  "  D2D-PASTE-ALL.txt + BISAC-D2D.txt",
  "",
  "See D2D-UPLOAD-STEPS.txt · docs/kdp-money-priority.md",
  "Screen log for batch 2: BATCH2-SCREEN-2026-12-14.txt",
  "",
].join("\n");
fs.writeFileSync(path.join(outRoot, "START-HERE.txt"), startHere, "utf8");

console.log(`Wrote ${KDP_MONEY_PRIORITY.length} paste sheets → ${outRoot}`);
console.log(`Quality holds: ${KDP_MONEY_QUALITY_HOLD.length}`);
