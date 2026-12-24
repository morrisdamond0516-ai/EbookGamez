/**
 * Build COMPLETE KDP upload folders for the money-priority shortlist:
 *   UPLOAD-1-MANUSCRIPT.epub
 *   UPLOAD-2-COVER.jpg
 *   ebook/ + paperback/ helpers
 *   KDP-PASTE-ALL.txt (metadata)
 *
 * Fiction ranks reuse existing tmp/kdp-upload-now packs (copy).
 * High-intent ranks generate EPUB/cover/PDF from the local draft.
 *
 *   node script/run-tsx.mjs script/export-kdp-money-priority-packs.ts
 *   node script/run-tsx.mjs script/export-kdp-money-priority-packs.ts --only=1,2,3
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { generateDistributionEpub } from "../server/epubGenerator.ts";
import { createPdfFromContent } from "../server/contentStudio.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import {
  KDP_MONEY_PRIORITY,
  KDP_MONEY_QUALITY_HOLD,
  bisacForMoneyItem,
  formatMoneyPriorityD2dPaste,
} from "../shared/kdpMoneyPriority";

const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const onlyRanks = onlyArg
  ? onlyArg
      .slice("--only=".length)
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n))
  : null;

const OUT = path.join(process.cwd(), "tmp", "kdp-money-priority");
fs.mkdirSync(OUT, { recursive: true });

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function writePaste(dir: string, b: (typeof KDP_MONEY_PRIORITY)[0]) {
  const title = b.listingTitle || b.title;
  const sheet = `KDP PASTE SHEET — #${b.rank} ${title}
==============================
Batch date: ${b.batchDate}

FILES TO UPLOAD:
  Manuscript → UPLOAD-1-MANUSCRIPT.epub
  Cover      → UPLOAD-2-COVER.jpg

Title: ${title}
${b.subtitle ? `Subtitle: ${b.subtitle}` : ""}
Author: ${b.author}
Sexually explicit: ${b.sexuallyExplicit}
Primary audience: ${b.primaryAudience}
Reading age: ${b.readingAgeFrom} to ${b.readingAgeTo}
Price ebook: $${b.suggestPriceEbook}
Price paperback: $${b.suggestPricePaperback}
DRM: Yes
Royalty: ${b.royaltyPlanEbook}
AI-generated text: YES — disclose
AI-generated images: ${b.aiImages ? "YES — disclose" : "NO"}
Draft ID: ${b.draftId}
Catalog ID: ${b.catalogId ?? "n/a"}
Money rank: ${b.rank} — ${b.moneyWhy}

--- DESCRIPTION ---
${b.description}

--- 7 KEYWORDS ---
${b.keywords.map((k, i) => `${i + 1}. ${k}`).join("\n")}

--- CATEGORIES ---
${b.categories.map((c, i) => `${i + 1}. ${c}`).join("\n")}

--- OTHER PLATFORMS ---
• Draft2Digital: open D2D-PASTE-ALL.txt in this folder (BISAC + channels)
${b.otherPlatformNotes.map((n) => `• ${n}`).join("\n")}
• Do not enroll in KDP Select if distributing wide on D2D

--- PRE-UPLOAD ---
${b.preUploadRequirements.map((r) => `• ${r}`).join("\n") || "• None"}

${b.requiredDisclaimer ? `--- DISCLAIMER (front matter) ---\n${b.requiredDisclaimer}\n` : ""}
`;
  const bisac = bisacForMoneyItem(b);
  const d2d = formatMoneyPriorityD2dPaste(b);
  fs.writeFileSync(path.join(dir, "KDP-PASTE-ALL.txt"), sheet, "utf8");
  fs.writeFileSync(path.join(dir, "D2D-PASTE-ALL.txt"), d2d, "utf8");
  fs.writeFileSync(path.join(dir, "kdp-listing.txt"), sheet, "utf8");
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
  fs.writeFileSync(path.join(dir, "BISAC-D2D.txt"), bisac.join("\n") + "\n", "utf8");
}

function labelUploads(dir: string) {
  const ebookDir = path.join(dir, "ebook");
  if (!fs.existsSync(ebookDir)) return false;
  const files = fs.readdirSync(ebookDir);
  const epub = files.find((f) => f.toLowerCase().endsWith(".epub"));
  const cover = files.find((f) => /^cover-front-kdp\.jpg$/i.test(f));
  if (!epub || !cover) return false;
  fs.copyFileSync(path.join(ebookDir, epub), path.join(dir, "UPLOAD-1-MANUSCRIPT.epub"));
  fs.copyFileSync(path.join(ebookDir, cover), path.join(dir, "UPLOAD-2-COVER.jpg"));
  fs.writeFileSync(
    path.join(dir, "UPLOAD-THIS-BOOK.txt"),
    [
      "Upload these TWO files to KDP Kindle:",
      "  1) UPLOAD-1-MANUSCRIPT.epub  → Manuscript",
      "  2) UPLOAD-2-COVER.jpg        → Book cover image",
      "",
      "Paste form fields from: KDP-PASTE-ALL.txt",
      "Draft2Digital paste: D2D-PASTE-ALL.txt (same EPUB + cover)",
      "Paperback helpers (if any): paperback/",
      "",
    ].join("\n"),
    "utf8",
  );
  return true;
}

async function copyFictionPack(b: (typeof KDP_MONEY_PRIORITY)[0], dir: string) {
  const src = b.packFolder ? path.join(process.cwd(), b.packFolder) : null;
  if (!src || !fs.existsSync(src)) {
    fs.writeFileSync(
      path.join(dir, "MISSING-PACK.txt"),
      `Expected fiction pack at ${b.packFolder || "(none)"} — not found.\n`,
      "utf8",
    );
    return { ok: false, reason: "missing fiction pack" };
  }
  // Copy upload essentials (+ ebook/paperback helpers)
  for (const name of [
    "UPLOAD-1-MANUSCRIPT.epub",
    "UPLOAD-2-COVER.jpg",
    "UPLOAD-THIS-BOOK.txt",
    "KDP-PASTE-ALL.txt",
    "kdp-listing.txt",
    "README.txt",
    "COVER-DIMENSIONS.txt",
  ]) {
    const p = path.join(src, name);
    if (fs.existsSync(p)) fs.copyFileSync(p, path.join(dir, name));
  }
  for (const sub of ["ebook", "paperback"]) {
    const from = path.join(src, sub);
    if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(dir, sub), { recursive: true });
  }
  writePaste(dir, b);
  if (!fs.existsSync(path.join(dir, "UPLOAD-1-MANUSCRIPT.epub"))) {
    labelUploads(dir);
  } else if (!fs.existsSync(path.join(dir, "UPLOAD-2-COVER.jpg"))) {
    labelUploads(dir);
  }
  const has = fs.existsSync(path.join(dir, "UPLOAD-1-MANUSCRIPT.epub")) &&
    fs.existsSync(path.join(dir, "UPLOAD-2-COVER.jpg"));
  return { ok: has, reason: has ? "copied fiction pack" : "fiction pack incomplete" };
}

async function generateHowToPack(b: (typeof KDP_MONEY_PRIORITY)[0], dir: string) {
  const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, b.draftId)).limit(1);
  if (!draft || !(draft.content || "").trim()) {
    fs.writeFileSync(path.join(dir, "MISSING-MANUSCRIPT.txt"), `Draft #${b.draftId} missing content.\n`, "utf8");
    return { ok: false, reason: "no draft content" };
  }

  const title = b.listingTitle || b.title;
  const ebookDir = path.join(dir, "ebook");
  const paperDir = path.join(dir, "paperback");
  fs.mkdirSync(ebookDir, { recursive: true });
  fs.mkdirSync(paperDir, { recursive: true });

  const issues: string[] = [];

  // Cover
  const coverUrl = draft.coverUrl || draft.backgroundUrl || null;
  if (coverUrl) {
    let buf = await loadCoverBuffer(coverUrl);
    if (!buf && coverUrl.startsWith("/")) {
      try {
        const res = await fetch(`https://ebookgamez.com${coverUrl}`, { signal: AbortSignal.timeout(60_000) });
        if (res.ok) buf = Buffer.from(await res.arrayBuffer());
      } catch {
        /* ignore */
      }
    }
    if (buf) {
      fs.writeFileSync(path.join(ebookDir, "cover-front-original.png"), buf);
      try {
        const prepared = await prepareKdpCovers(buf, { title, formats: b.formats });
        fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
        fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
        fs.writeFileSync(path.join(dir, "COVER-DIMENSIONS.txt"), prepared.reportText, "utf8");
      } catch (e: any) {
        issues.push(`Cover resize failed: ${e?.message || e}`);
      }
    } else {
      issues.push("Cover could not be loaded");
    }
  } else {
    issues.push("No cover URL on draft");
  }

  // EPUB
  try {
    const epubBuf = await generateDistributionEpub(draft.id);
    fs.writeFileSync(path.join(ebookDir, `${slugify(title)}.epub`), epubBuf);
  } catch (e: any) {
    issues.push(`EPUB failed: ${e?.message || e}`);
  }

  // Paperback interior PDF (with disclaimer prepended when needed)
  try {
    let content = draft.content || "";
    if (b.requiredDisclaimer && !/DISCLAIMER/i.test(content.slice(0, 2500))) {
      content = `# Disclaimer\n\n${b.requiredDisclaimer}\n\n---\n\n${content}`;
    }
    const pdfUrl = await createPdfFromContent(title, content);
    const abs = path.join(process.cwd(), pdfUrl.replace(/^\//, ""));
    if (fs.existsSync(abs)) {
      fs.copyFileSync(abs, path.join(paperDir, `${slugify(title)}-interior.pdf`));
    } else {
      issues.push("PDF path returned but file missing");
    }
  } catch (e: any) {
    issues.push(`PDF failed: ${e?.message || e}`);
  }

  writePaste(dir, b);
  if (issues.length) {
    fs.writeFileSync(path.join(dir, "FIXES-NEEDED.txt"), issues.map((i, n) => `${n + 1}. ${i}`).join("\n") + "\n", "utf8");
  }
  fs.writeFileSync(
    path.join(dir, "README.txt"),
    [
      "HOW TO UPLOAD",
      "=============",
      "1. UPLOAD-1-MANUSCRIPT.epub → KDP Manuscript",
      "2. UPLOAD-2-COVER.jpg → KDP Cover",
      "3. Paste fields from KDP-PASTE-ALL.txt",
      "4. Draft2Digital: same EPUB/cover + D2D-PASTE-ALL.txt (skip Amazon if using KDP)",
      "5. Paperback: paperback/*-interior.pdf + Cover Creator with cover-front-300dpi.jpg",
      "",
    ].join("\n"),
    "utf8",
  );

  const labeled = labelUploads(dir);
  return {
    ok: labeled,
    reason: labeled ? `generated (${issues.length} warnings)` : `incomplete: ${issues.join("; ") || "missing epub/cover"}`,
  };
}

const startHere = [
  "START HERE — MONEY PRIORITY KDP + D2D PACK",
  "=========================================",
  "",
  "Upload books in rank order (01 first). Each folder has:",
  "",
  "  UPLOAD-1-MANUSCRIPT.epub   ← Manuscript (KDP + Draft2Digital)",
  "  UPLOAD-2-COVER.jpg         ← Cover (KDP + Draft2Digital)",
  "  KDP-PASTE-ALL.txt          ← Amazon KDP fields",
  "  D2D-PASTE-ALL.txt          ← Draft2Digital / wide (BISAC, age, price, channels)",
  "  BISAC-D2D.txt              ← BISAC codes only",
  "",
  "Also see: D2D-UPLOAD-STEPS.txt in this folder",
  "Full ranking + platform field guide: docs/kdp-money-priority.md",
  "",
  "Electrical Wiring is NOT in these folders (quality hold — missing chapter art).",
  "",
].join("\n");
fs.writeFileSync(path.join(OUT, "START-HERE.txt"), startHere, "utf8");

const d2dSteps = [
  "DRAFT2DIGITAL — MONEY PRIORITY LIST",
  "==================================",
  "",
  "FILES (required)",
  "----------------",
  "1. Manuscript: UPLOAD-1-MANUSCRIPT.epub",
  "2. Cover:      UPLOAD-2-COVER.jpg",
  "",
  "METADATA — paste from each folder’s D2D-PASTE-ALL.txt",
  "-----------------------------------------------------",
  "• Title (+ subtitle if listed)",
  "• Author",
  "• Description",
  "• Language: English",
  "• BISAC (1–3 — put #1 first)",
  "• Ebook list price (USD)",
  "• Audience / age band (Adult 18+ for this list)",
  "• AI disclosure: text (and images when noted)",
  "",
  "CHANNELS",
  "--------",
  "ON: Apple Books, Barnes & Noble, Kobo, Google Play Books, libraries if offered",
  "OFF: Amazon / Kindle on D2D if you already upload that title on KDP",
  "Do NOT enroll in KDP Select if going wide on D2D.",
  "",
  "ORDER OF WORK",
  "-------------",
  "1. Open book folder → D2D-PASTE-ALL.txt",
  "2. Create new ebook on Draft2Digital",
  "3. Upload EPUB + cover",
  "4. Paste title, description, price, ages",
  "5. Pick BISACs in listed order",
  "6. Choose stores (skip Amazon if using KDP)",
  "7. Publish",
  "",
].join("\n");
fs.writeFileSync(path.join(OUT, "D2D-UPLOAD-STEPS.txt"), d2dSteps, "utf8");

const books = KDP_MONEY_PRIORITY.filter((b) => !onlyRanks || onlyRanks.includes(b.rank));
const summary: string[] = ["rank,title,draftId,ok,note"];

for (const b of books) {
  const title = b.listingTitle || b.title;
  const dir = path.join(OUT, `${String(b.rank).padStart(2, "0")}-${slugify(title)}`);
  fs.mkdirSync(dir, { recursive: true });
  console.log(`\n[${b.rank}/20] ${title} (draft ${b.draftId}, ${b.bucket})`);

  const result =
    b.bucket === "fiction" && b.packFolder
      ? await copyFictionPack(b, dir)
      : await generateHowToPack(b, dir);

  console.log(`  → ${result.ok ? "OK" : "FAIL"} ${result.reason}`);
  summary.push(
    [b.rank, JSON.stringify(title), b.draftId, result.ok ? "yes" : "no", JSON.stringify(result.reason)].join(","),
  );
}

fs.writeFileSync(path.join(OUT, "EXPORT-STATUS.csv"), summary.join("\n") + "\n", "utf8");

const holdNote = [
  "QUALITY HOLD — not exported",
  "===========================",
  ...KDP_MONEY_QUALITY_HOLD.map(
    (h) => `- ${h.title} (draft ${h.draftId}, catalog ${h.catalogId}): ${h.qualityFail}`,
  ),
  "",
].join("\n");
fs.writeFileSync(path.join(OUT, "QUALITY-HOLD.txt"), holdNote, "utf8");

console.log(`\nDone → ${OUT}`);
console.log("Open START-HERE.txt, then each 01-… folder’s UPLOAD-1 / UPLOAD-2 files.");
process.exit(0);
