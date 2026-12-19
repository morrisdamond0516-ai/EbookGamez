/**
 * Package KDP_KIDS_UPLOAD_NOW — children's chapter books for Kindle.
 * Manuscript + marketing cover separate; no HTML cover.xhtml; fill (no letterbox).
 *
 *   npx tsx --import ./script/load-env.ts script/export-kdp-kids-now.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { generateDistributionEpub, validateDistributionEpub } from "../server/epubGenerator.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import { KDP_KIDS_UPLOAD_NOW, KDP_KIDS_FIX_LATER } from "../shared/kdpQueues.ts";
import {
  assessDraftPackQuality,
  formatPackQualityReport,
} from "../server/crossPlatformQuality.ts";
import { usesPictureBookStoreDesign } from "../shared/childrensBookProfiles.ts";

const FORCE = process.argv.includes("--force");
const outRoot = path.join(process.cwd(), "tmp", "kdp-kids-upload-now");

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 52);
}

async function validateEpub(buf: Buffer): Promise<string[]> {
  return validateDistributionEpub(buf);
}

async function main() {
  if (fs.existsSync(outRoot)) {
    fs.rmSync(outRoot, { recursive: true, force: true });
  }
  fs.mkdirSync(outRoot, { recursive: true });

  const rules = [
    "KDP KIDS — FILE SEPARATION (Amazon G6GTK3T3NUHKLEFX)",
    "====================================================",
    "",
    "1) Manuscript slot → ebook/*.epub  (NO HTML cover page)",
    "2) Cover image slot → ebook/cover-front-kdp.jpg  (FRONT ONLY, filled 1600×2560)",
    "3) Audience = Children  |  Sexually explicit = No",
    "4) Use EACH book's reading age (not 18–100)",
    "5) Disclose AI text + images = YES",
    "6) Author field: EbookGamez (never put a website URL)",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outRoot, "KDP-FILE-SEPARATION-RULES.txt"), rules, "utf8");

  const master: string[] = [
    "KDP KIDS MASTER LIST",
    "====================",
    `Count: ${KDP_KIDS_UPLOAD_NOW.length}`,
    "Audience: Children | Explicit: No | DRM: Yes | Royalty: 70% | AI disclose: Yes",
    "",
  ];
  const manifest = [
    "index,draftId,catalogId,listingTitle,folder,epubKB,words,ageFrom,ageTo,validated",
  ];

  let ok = 0;
  let fail = 0;

  for (let i = 0; i < KDP_KIDS_UPLOAD_NOW.length; i++) {
    const item = KDP_KIDS_UPLOAD_NOW[i];
    const n = i + 1;
    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    const listingTitle = item.listingTitle || item.title;
    const folderName = `${String(n).padStart(2, "0")}-${slugify(listingTitle)}`;
    const folder = path.join(outRoot, folderName);
    const ebookDir = path.join(folder, "ebook");
    fs.mkdirSync(ebookDir, { recursive: true });

    console.log(`\n[${n}/${KDP_KIDS_UPLOAD_NOW.length}] #${item.draftId} ${listingTitle}`);

    const pictureBook = usesPictureBookStoreDesign(draft?.content, draft?.genre);
    if (!draft?.content || (!pictureBook && draft.content.length < 5000) || (pictureBook && draft.content.trim().length < 400)) {
      console.log("  FAIL no manuscript");
      fail++;
      continue;
    }

    const quality = await assessDraftPackQuality(draft);
    fs.writeFileSync(path.join(folder, "QUALITY-REPORT.txt"), formatPackQualityReport(quality) + "\n", "utf8");
    console.log(
      `  quality ${quality.pass ? "PASS" : "FAIL"} art=${quality.resolvedIllustrations}/${quality.pendingIllustrations}`,
    );
    if (!quality.pass) {
      for (const b of quality.blockers) console.log(`    BLOCK: ${b}`);
      fs.writeFileSync(
        path.join(folder, "QUALITY-FAIL.txt"),
        [
          "DO NOT UPLOAD — kids pack quality failed (usually missing chapter illustrations)",
          "",
          formatPackQualityReport(quality),
          "",
        ].join("\n"),
        "utf8",
      );
      if (!FORCE) {
        fail++;
        continue;
      }
      console.log("  WARN --force: packaging despite quality FAIL");
    }

    const words = draft.content.trim().split(/\s+/).filter(Boolean).length;

    fs.writeFileSync(
      path.join(folder, "kdp-listing.txt"),
      [
        `Title: ${listingTitle}`,
        item.listingTitle && item.listingTitle !== item.title ? `Full/DB title: ${item.title}` : null,
        `Author: EbookGamez`,
        "",
        `SEXUALLY EXPLICIT CONTENT: No`,
        `PRIMARY AUDIENCE: Children`,
        `READING AGE (FROM–TO): ${item.readingAgeFrom} to ${item.readingAgeTo}`,
        `  KDP Minimum age: ${item.readingAgeFrom}`,
        `  KDP Maximum age: ${item.readingAgeTo}`,
        "",
        "DESCRIPTION:",
        item.description,
        "",
        "CATEGORIES:",
        ...item.categories.map((c, idx) => `${idx + 1}. ${c}`),
        "",
        "7 KEYWORDS:",
        ...item.keywords.slice(0, 7).map((k, idx) => `${idx + 1}. ${k}`),
        "",
        `Suggested ebook price: $${item.suggestPriceEbook}`,
        "AI-generated text: YES — disclose",
        "AI-generated images: YES — disclose",
        `Draft ID: ${item.draftId}`,
        item.catalogId != null ? `Catalog ID: ${item.catalogId}` : "Catalog ID: (resolve by title)",
        "",
      ]
        .filter((x) => x != null)
        .join("\n"),
      "utf8",
    );

    fs.writeFileSync(path.join(folder, "DESCRIPTION-ONLY.txt"), item.description, "utf8");

    const coverUrl = draft.coverUrl || draft.backgroundUrl;
    const raw = await loadCoverBuffer(coverUrl);
    if (raw) {
      const prepared = await prepareKdpCovers(raw, { title: listingTitle, formats: "ebook" });
      fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
      fs.writeFileSync(path.join(ebookDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
      fs.writeFileSync(path.join(ebookDir, "COVER-DIMENSIONS.txt"), prepared.reportText, "utf8");
      // keep a copy of source art for reprocess
      fs.writeFileSync(path.join(ebookDir, "cover-front-original.png"), raw);
    } else {
      console.log("  WARN no cover buffer");
    }

    let epubKB = 0;
    let validated = "FAIL";
    try {
      const epubBuf = await generateDistributionEpub(item.draftId);
      const epubName = `${slugify(listingTitle)}.epub`;
      fs.writeFileSync(path.join(ebookDir, epubName), epubBuf);
      epubKB = Math.round(epubBuf.length / 1024);
      const issues = await validateEpub(epubBuf);
      validated = issues.length ? issues.join("; ") : "OK";
      console.log(`  ${epubKB}KB words~${words} ages ${item.readingAgeFrom}-${item.readingAgeTo} ${validated}`);
      if (issues.length) fail++;
      else ok++;
    } catch (e: any) {
      console.log("  EPUB error", e?.message || e);
      validated = String(e?.message || e);
      fail++;
    }

    fs.writeFileSync(
      path.join(folder, "README.txt"),
      [
        "UPLOAD TO KDP — CHILDREN'S BOOK",
        "==============================",
        `1. Manuscript: ebook/*.epub`,
        `2. Cover:      ebook/cover-front-kdp.jpg`,
        `3. Audience:   Children`,
        `4. Ages:       ${item.readingAgeFrom}–${item.readingAgeTo}`,
        `5. Explicit:   No`,
        `6. Price:      $${item.suggestPriceEbook} (70% royalty, DRM Yes)`,
        `7. Paste:      kdp-listing.txt`,
        `8. Disclose AI text + images`,
        "",
        `Validation: ${validated}`,
        "",
      ].join("\n"),
      "utf8",
    );

    master.push(
      `${n}. ${listingTitle}`,
      `   draft=${item.draftId} folder=${folderName}`,
      `   ages=${item.readingAgeFrom}-${item.readingAgeTo} price=$${item.suggestPriceEbook} ~${words} words ${epubKB}KB ${validated}`,
      "",
    );
    manifest.push(
      [
        n,
        item.draftId,
        item.catalogId ?? "",
        JSON.stringify(listingTitle),
        folderName,
        epubKB,
        words,
        item.readingAgeFrom,
        item.readingAgeTo,
        JSON.stringify(validated),
      ].join(","),
    );
  }

  fs.writeFileSync(
    path.join(outRoot, "FIX-LATER.txt"),
    [
      "KDP KIDS FIX LATER (do not upload yet)",
      "=====================================",
      ...KDP_KIDS_FIX_LATER.map(
        (x, i) => `${i + 1}. ${x.title}\n   draft=${x.draftId} | ${x.reason}\n`,
      ),
    ].join("\n"),
    "utf8",
  );
  fs.writeFileSync(path.join(outRoot, "MASTER-LIST.txt"), master.join("\n"), "utf8");
  fs.writeFileSync(path.join(outRoot, "MANIFEST.csv"), manifest.join("\n") + "\n", "utf8");

  // docs mirror
  const docsPath = path.join(process.cwd(), "docs", "kdp-queues.md");
  let docs = fs.existsSync(docsPath) ? fs.readFileSync(docsPath, "utf8") : "# KDP queues\n";
  if (!docs.includes("## Kids upload now")) {
    docs += [
      "",
      "## Kids upload now",
      `See \`tmp/kdp-kids-upload-now/\` (${KDP_KIDS_UPLOAD_NOW.length} children's chapter books).`,
      "Source of truth: `shared/kdpQueues.ts` → `KDP_KIDS_UPLOAD_NOW`.",
      "Ages are per-book (Children audience — not adult 18–100).",
      "Export: `npx tsx --import ./script/load-env.ts script/export-kdp-kids-now.ts`",
      "",
    ].join("\n");
    fs.writeFileSync(docsPath, docs, "utf8");
  }

  console.log(`\nDone OK=${ok} issues=${fail} → ${outRoot}`);
  process.exit(fail && !ok ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
