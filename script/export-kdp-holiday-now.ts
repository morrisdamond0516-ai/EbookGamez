/**
 * Package KDP_HOLIDAY_UPLOAD_NOW (Christmas / seasonal) for KDP + other platforms.
 *
 * Refuses to write UPLOAD-* files when pack-quality fails (missing kids illustrations, etc.).
 * Use --force only as an explicit override (still writes QUALITY-FAIL.txt).
 *
 *   node script/run-tsx.mjs script/export-kdp-holiday-now.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { eq } from "drizzle-orm";
import { generateDistributionEpub, validateDistributionEpub, writeDistributionEpubZip } from "../server/epubGenerator.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { createPdfFromContent } from "../server/contentStudio.ts";
import {
  assessDraftPackQuality,
  formatPackQualityReport,
} from "../server/crossPlatformQuality.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { KDP_HOLIDAY_UPLOAD_NOW, KDP_HOLIDAY_QUALITY_HOLD } from "../shared/kdpQueues.ts";
import { formatKdpAiDisclosurePaste } from "../shared/kdpAiDisclosure.ts";
import { formatKdpAccessibilityPasteForDraft } from "../shared/kdpAccessibility.ts";
import {
  PICTURE_BOOK_STORE_POLICY,
  usesPictureBookStoreDesign,
} from "../shared/childrensBookProfiles.ts";

const FORCE = process.argv.includes("--force");

const outRoot = path.join(process.cwd(), "tmp", "kdp-holiday-upload-now");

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

/** Ensure EPUB has OPF cover-image + images/cover.jpg (KDP needs both slots separate). */
async function ensureEpubInternalCover(epubPath: string, coverJpg: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(fs.readFileSync(epubPath));
  zip.file("OEBPS/images/cover.jpg", coverJpg);
  let opf = (await zip.file("OEBPS/content.opf")?.async("string")) || "";
  if (opf && !/properties="cover-image"/.test(opf) && !/properties='cover-image'/.test(opf)) {
    if (!/id="cover-image"/.test(opf)) {
      opf = opf.replace(
        /(<manifest[^>]*>)/i,
        `$1\n    <item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>`,
      );
    } else {
      opf = opf.replace(
        /<item id="cover-image"[^/]*\/>/i,
        `<item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>`,
      );
    }
    if (!/<meta name="cover"/i.test(opf)) {
      opf = opf.replace(/<\/metadata>/i, `    <meta name="cover" content="cover-image"/>\n  </metadata>`);
    }
    zip.file("OEBPS/content.opf", opf);
  }
  const out = await writeDistributionEpubZip(zip);
  fs.writeFileSync(epubPath, out);
  return out;
}

async function fetchLiveCover(url: string | null | undefined): Promise<Buffer | null> {
  if (!url) return null;
  let buf = await loadCoverBuffer(url);
  if (buf) return buf;
  if (url.startsWith("/")) {
    try {
      const res = await fetch(`https://ebookgamez.com${url}`, { signal: AbortSignal.timeout(60_000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {
      /* ignore */
    }
  }
  return null;
}

async function main() {
  fs.mkdirSync(outRoot, { recursive: true });

  fs.writeFileSync(
    path.join(outRoot, "START-HERE.txt"),
    [
      "START HERE — HOLIDAY / CHRISTMAS KDP PACK",
      "========================================",
      "",
      "Each numbered folder has:",
      "  UPLOAD-1-MANUSCRIPT.epub",
      "  UPLOAD-2-COVER.jpg   (ebook / Kindle / D2D — storefront-polished 1600×2560)",
      "  UPLOAD-3-PAPERBACK-FRONT-ONLY.jpg  (paperback FRONT panel @ 300 DPI — NOT a full wrap)",
      "  PAPERBACK-COVER-README.txt  (how to use the paperback front in Cover Creator)",
      "  KDP-PASTE-ALL.txt   (Amazon KDP: ages, description, 7 keywords, categories, prices)",
      "  D2D-PASTE-ALL.txt   (Draft2Digital / wide: BISAC, age band, price, channel notes)",
      "  BISAC-D2D.txt       (BISAC codes only)",
      "  COVER-DIMENSIONS.txt (how the cover was prepared for online stores)",
      "",
      "Covers are auto-prepared to look sharp on KDP / Apple / Kobo / Google thumbnails",
      "(fill crop, no letterbox, mild clarity polish). Do not swap in a raw unprocessed AI file.",
      "Paperback needs Cover Creator or a full wrap PDF — UPLOAD-3 is front-only on purpose.",
      "",
      "Upload the SAME EPUB + cover to KDP and to Draft2Digital.",
      "If using D2D for Apple/Kobo/B&N/Google: do NOT put the title in KDP Select.",
      "See also: D2D-UPLOAD-STEPS.txt in this pack root.",
      "Source of truth: shared/kdpQueues.ts → KDP_HOLIDAY_UPLOAD_NOW",
      "Pack quality (cover + illustrations) is REQUIRED — fails write QUALITY-FAIL.txt, not UPLOAD files.",
      "",
    ].join("\n"),
    "utf8",
  );

  fs.writeFileSync(
    path.join(outRoot, "QUALITY-HOLD.txt"),
    [
      "HOLIDAY QUALITY HOLD — not packaged",
      "==================================",
      "",
      ...KDP_HOLIDAY_QUALITY_HOLD.map(
        (h) => `- ${h.title} (draft ${h.draftId}): ${h.qualityFail}`,
      ),
      "",
    ].join("\n"),
    "utf8",
  );

  const master: string[] = [
    "KDP HOLIDAY MASTER LIST (Christmas)",
    "==================================",
    `Count: ${KDP_HOLIDAY_UPLOAD_NOW.length}`,
    "AI disclose: Yes | DRM: Yes | Royalty: 70%",
    "Pack quality gate: ON (illustration / cover blockers refuse UPLOAD files)",
    "",
  ];
  const manifest = [
    "index,draftId,title,audience,ageFrom,ageTo,ebookPrice,folder,epubKB,words,validated,quality",
  ];

  let ok = 0;
  let fail = 0;

  for (let i = 0; i < KDP_HOLIDAY_UPLOAD_NOW.length; i++) {
    const item = KDP_HOLIDAY_UPLOAD_NOW[i];
    const n = i + 1;
    const listingTitle = item.listingTitle || item.title;
    const folderName = `${String(n).padStart(2, "0")}-${slugify(listingTitle)}`;
    const folder = path.join(outRoot, folderName);
    const ebookDir = path.join(folder, "ebook");
    const paperDir = path.join(folder, "paperback");
    fs.mkdirSync(ebookDir, { recursive: true });
    fs.mkdirSync(paperDir, { recursive: true });

    console.log(`\n[${n}/${KDP_HOLIDAY_UPLOAD_NOW.length}] #${item.draftId} ${listingTitle}`);

    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    const pictureBook = usesPictureBookStoreDesign(draft?.content, draft?.genre);
    if (!draft?.content || (!pictureBook && draft.content.length < 5000) || (pictureBook && draft.content.trim().length < 400)) {
      console.log("  FAIL no local manuscript — pull from live first");
      fail++;
      fs.writeFileSync(path.join(folder, "MISSING-MANUSCRIPT.txt"), "Pull live draft first.\n", "utf8");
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
          "DO NOT UPLOAD — pack quality failed",
          "",
          formatPackQualityReport(quality),
          "",
          FORCE
            ? "Packaged anyway because --force was passed. Fix art before real KDP upload."
            : "Re-run export after fixing blockers. --force overrides (not recommended).",
          "",
        ].join("\n"),
        "utf8",
      );
      if (!FORCE) {
        fail++;
        master.push(
          `${n}. ${listingTitle}`,
          `   draft=${item.draftId} QUALITY HOLD — not packaged`,
          `   blockers: ${quality.blockers.join("; ")}`,
          "",
        );
        manifest.push(
          [
            n,
            item.draftId,
            JSON.stringify(listingTitle),
            item.primaryAudience,
            item.readingAgeFrom,
            item.readingAgeTo,
            item.suggestPriceEbook,
            folderName,
            0,
            quality.words,
            JSON.stringify("QUALITY_HOLD"),
            JSON.stringify("FAIL"),
          ].join(","),
        );
        continue;
      }
      console.log("  WARN --force: packaging despite quality FAIL");
    }

    const words = draft.content.trim().split(/\s+/).filter(Boolean).length;

    const paste = [
      `KDP / STORE PASTE SHEET — Holiday #${n} ${listingTitle}`,
      "==============================",
      "",
      "FILES TO UPLOAD:",
      "  Manuscript → UPLOAD-1-MANUSCRIPT.epub",
      "  Cover      → UPLOAD-2-COVER.jpg",
      "",
      `Title: ${listingTitle}`,
      item.subtitle ? `Subtitle: ${item.subtitle}` : null,
      "Author: EbookGamez",
      "Sexually explicit: No",
      `Primary audience: ${item.primaryAudience}`,
      `Reading age: ${item.readingAgeFrom} to ${item.readingAgeTo}`,
      `Holiday: Christmas`,
      `Genre: ${item.genre}`,
      `Price ebook: $${item.suggestPriceEbook}`,
      `Price paperback: $${item.suggestPricePaperback}`,
      "DRM: Yes",
      "Royalty: 70%",
      `Draft ID: ${item.draftId}`,
      "",
      "--- AI-GENERATED CONTENT (Amazon questionnaire) ---",
      formatKdpAiDisclosurePaste(),
      "",
      "--- ACCESSIBILITY FEATURES (Amazon questionnaire) ---",
      formatKdpAccessibilityPasteForDraft(draft),
      "",
      "--- DESCRIPTION ---",
      item.description,
      "",
      "--- 7 KEYWORDS ---",
      ...item.keywords.slice(0, 7).map((k, idx) => `${idx + 1}. ${k}`),
      "",
      "--- CATEGORIES ---",
      ...item.categories.map((c, idx) => `${idx + 1}. ${c}`),
      "",
      "--- OTHER PLATFORMS ---",
      "• Draft2Digital: open D2D-PASTE-ALL.txt in this folder (BISAC + channels)",
      "• Apple / Google / Kobo via D2D: same EPUB + cover; skip Amazon channel on D2D if using KDP",
      "• Disclose AI text/images where the store asks",
      "• Do not enroll in KDP Select if distributing wide on D2D",
      "",
    ]
      .filter((x) => x != null)
      .join("\n");

    const bisac =
      item.primaryAudience === "Young Adult"
        ? [
            "YAF052020 — YOUNG ADULT FICTION / Romance / Contemporary",
            "YAF024050 — YOUNG ADULT FICTION / Holidays & Celebrations / Christmas & Advent",
            "YAF052000 — YOUNG ADULT FICTION / Romance / General",
          ]
        : [
            "JUV017010 — JUVENILE FICTION / Holidays & Celebrations / Christmas & Advent",
            "JUV045000 — JUVENILE FICTION / Readers / Chapter Books",
            "JUV039060 — JUVENILE FICTION / Social Themes / Friendship",
          ];

    const audienceLine =
      item.primaryAudience === "Adult"
        ? "SELECT: My book contains content that is inappropriate for minors. Contains mature language or themes, situations, or images inappropriate for those under 18."
        : "SELECT: My book does NOT contain content inappropriate for minors. It is intended for a general audience.";
    const bisacRoot =
      item.primaryAudience === "Young Adult"
        ? "YOUNG ADULT FICTION"
        : item.primaryAudience === "Children"
          ? "JUVENILE FICTION"
          : "FICTION";

    const d2d = [
      `D2D CREATE NEW EBOOK — PASTE SHEET — Holiday #${n}`,
      "================================================",
      "",
      "Do NOT enroll this title in KDP Select if you also distribute via D2D.",
      "",
      "======== CREATE NEW EBOOK (Shared Metadata) ========",
      "",
      "--- Front Cover Art ---",
      "I have front cover art: YES",
      "Upload file: UPLOAD-2-COVER.jpg",
      "Size: 1600×2560 JPG (meets D2D 1600×2400+ guidance)",
      "Must include Book Title on the art: YES",
      "Do NOT upload a print wraparound here: FRONT ONLY",
      "",
      "--- Book Title* ---",
      listingTitle,
      item.subtitle ? `(Subtitle if asked later: ${item.subtitle})` : null,
      "",
      "--- Series ---",
      "(leave blank — standalone)",
      "",
      "--- Publisher ---",
      "EbookGamez",
      "",
      "--- Author Name* ---",
      "EbookGamez",
      "",
      "--- Language* ---",
      "English",
      "",
      "--- Volume Number ---",
      "(leave blank)",
      "",
      "--- Search Terms (Prioritized Search Terms) ---",
      ...item.keywords.slice(0, 7).map((k, idx) => `${idx + 1}. ${k}`),
      "",
      "--- Target Audience Age* ---",
      audienceLine,
      `(Ages ${item.readingAgeFrom}–${item.readingAgeTo}, ${item.primaryAudience})`,
      "",
      "--- Filter BISACS* / Prioritized BISAC ---",
      `Start under: ${bisacRoot}`,
      ...bisac.map((bCode, idx) => `${idx + 1}. ${bCode}`),
      "",
      "======== AFTER “Start eBook” ========",
      "Manuscript: UPLOAD-1-MANUSCRIPT.epub",
      "",
      "--- Description ---",
      item.description,
      "",
      `Ebook list price: $${item.suggestPriceEbook} USD`,
      "ISBN: leave blank for free D2D ISBN",
      "AI: YES — disclose text" +
        (item.primaryAudience === "Children" ? " + images" : " (disclose images if AI cover)"),
      "Channels ON: Apple, B&N, Kobo, Google Play (+ libraries)",
      "Channels OFF: Amazon if using KDP",
      "",
    ]
      .filter((x) => x != null)
      .join("\n");

    fs.writeFileSync(path.join(folder, "KDP-PASTE-ALL.txt"), paste, "utf8");
    fs.writeFileSync(path.join(folder, "D2D-PASTE-ALL.txt"), d2d, "utf8");
    fs.writeFileSync(path.join(folder, "kdp-listing.txt"), paste, "utf8");
    fs.writeFileSync(path.join(folder, "DESCRIPTION-ONLY.txt"), item.description, "utf8");
    fs.writeFileSync(
      path.join(folder, "KEYWORDS-ONLY.txt"),
      item.keywords.slice(0, 7).map((k, idx) => `${idx + 1}. ${k}`).join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(folder, "CATEGORIES-ONLY.txt"),
      item.categories.map((c, idx) => `${idx + 1}. ${c}`).join("\n"),
      "utf8",
    );
    fs.writeFileSync(path.join(folder, "BISAC-D2D.txt"), bisac.join("\n") + "\n", "utf8");

    const raw = await fetchLiveCover(draft.coverUrl || draft.backgroundUrl);
    if (raw) {
      const prepared = await prepareKdpCovers(raw, { title: listingTitle, formats: "both" });
      fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
      fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
      fs.writeFileSync(path.join(folder, "COVER-DIMENSIONS.txt"), prepared.reportText, "utf8");
      fs.writeFileSync(path.join(ebookDir, "cover-front-original.png"), raw);
    } else {
      console.log("  WARN no cover");
    }

    let epubKB = 0;
    let validated = "FAIL";
    try {
      let epubBuf = await generateDistributionEpub(item.draftId);
      const epubPath = path.join(ebookDir, `${slugify(listingTitle)}.epub`);
      fs.writeFileSync(epubPath, epubBuf);
      const marketingCover = path.join(ebookDir, "cover-front-kdp.jpg");
      if (fs.existsSync(marketingCover)) {
        epubBuf = await ensureEpubInternalCover(epubPath, fs.readFileSync(marketingCover));
      }
      epubKB = Math.round(epubBuf.length / 1024);
      const issues = await validateEpub(epubBuf);
      validated = issues.length ? issues.join("; ") : "OK";
      if (!issues.length && fs.existsSync(marketingCover)) {
        fs.copyFileSync(epubPath, path.join(folder, "UPLOAD-1-MANUSCRIPT.epub"));
        fs.copyFileSync(epubPath, path.join(folder, "UPLOAD-1-D2D-MANUSCRIPT.epub"));
        fs.copyFileSync(marketingCover, path.join(folder, "UPLOAD-2-COVER.jpg"));
        const paperCover = path.join(paperDir, "cover-front-300dpi.jpg");
        if (fs.existsSync(paperCover)) {
          // Visible at folder root — FRONT PANEL ONLY (not a full KDP wrap)
          fs.copyFileSync(
            paperCover,
            path.join(folder, "UPLOAD-3-PAPERBACK-FRONT-ONLY.jpg"),
          );
          fs.writeFileSync(
            path.join(folder, "PAPERBACK-COVER-README.txt"),
            [
              "PAPERBACK COVER — READ THIS",
              "===========================",
              "",
              "UPLOAD-3-PAPERBACK-FRONT-ONLY.jpg is the FRONT PANEL only @ 300 DPI",
              "(typically 1800×2700 for 6×9\").",
              "",
              "It will NOT work as a complete paperback wrap by itself.",
              "KDP paperback needs: back + spine + front + 0.125\" bleed.",
              "",
              "How to use:",
              "  1) In KDP paperback setup, use Cover Creator and upload this as the front image, OR",
              "  2) Build a full wrap PDF (back+spine+front) with KDP’s cover calculator.",
              "",
              "Ebook cover is separate: UPLOAD-2-COVER.jpg (1600×2560) for Kindle / D2D.",
              "",
            ].join("\n"),
            "utf8",
          );
        }
        ok++;
      } else {
        fail++;
      }
      console.log(`  ${epubKB}KB ~${words}w ages ${item.readingAgeFrom}-${item.readingAgeTo} ${validated}`);
    } catch (e: any) {
      console.log("  EPUB error", e?.message || e);
      validated = String(e?.message || e);
      fail++;
    }

    try {
      const pdfUrl = await createPdfFromContent(listingTitle, draft.content || "");
      const abs = path.join(process.cwd(), pdfUrl.replace(/^\//, ""));
      if (fs.existsSync(abs)) {
        fs.copyFileSync(abs, path.join(paperDir, `${slugify(listingTitle)}-interior.pdf`));
      }
    } catch (e: any) {
      console.log("  PDF warn", e?.message || e);
    }

    const everything = [
      `========== ${listingTitle} ==========`,
      "",
      "--- AMAZON KDP ---",
      `Title: ${listingTitle}`,
      item.subtitle ? `Subtitle: ${item.subtitle}` : null,
      "Author: EbookGamez",
      "Sexually explicit: No",
      `Primary audience: ${item.primaryAudience}`,
      `Reading age FROM: ${item.readingAgeFrom}`,
      `Reading age TO: ${item.readingAgeTo}`,
      `Ebook price: $${item.suggestPriceEbook}`,
      `Paperback price: $${item.suggestPricePaperback}`,
      "DRM: Yes | Royalty: 70% | KDP Select: NO if also on D2D",
      "",
      formatKdpAiDisclosurePaste(),
      "",
      formatKdpAccessibilityPasteForDraft(draft),
      "",
      "DESCRIPTION:",
      item.description,
      "",
      "KEYWORDS (7):",
      ...item.keywords.slice(0, 7).map((k, idx) => `${idx + 1}. ${k}`),
      "",
      "CATEGORIES (Amazon browse paths):",
      ...item.categories.map((c, idx) => `${idx + 1}. ${c}`),
      "",
      "--- DRAFT2DIGITAL ---",
      pictureBook
        ? `Picture-book store rule (${PICTURE_BOOK_STORE_POLICY.ages}): ${PICTURE_BOOK_STORE_POLICY.assemble} ${PICTURE_BOOK_STORE_POLICY.d2dIncident} ${PICTURE_BOOK_STORE_POLICY.d2dEpubReject}`
        : "(Same title / description / price / ages)",
      "BISAC (most important first):",
      ...bisac.map((b, idx) => `${idx + 1}. ${b}`),
      "Channels ON: Apple, B&N, Kobo, Google Play (+ libraries if offered)",
      "Channels OFF: Amazon (if using KDP for Amazon)",
      "ISBN: free D2D ISBN OK",
      "",
      "FILES: UPLOAD-1-MANUSCRIPT.epub + UPLOAD-2-COVER.jpg",
      "",
    ]
      .filter((x) => x != null)
      .join("\n");

    fs.writeFileSync(path.join(folder, "00-COPY-PASTE-EVERYTHING.txt"), everything, "utf8");
    fs.writeFileSync(
      path.join(folder, "UPLOAD-THIS-BOOK.txt"),
      [
        `BOOK: ${listingTitle}`,
        "",
        "1) Upload UPLOAD-1-MANUSCRIPT.epub",
        "2) Upload UPLOAD-2-COVER.jpg",
        "3) Open 00-COPY-PASTE-EVERYTHING.txt — FULL description, categories/BISAC, keywords, ages, prices",
        "",
        everything,
      ].join("\n"),
      "utf8",
    );

    master.push(
      `${n}. ${listingTitle}`,
      `   draft=${item.draftId} audience=${item.primaryAudience} ages=${item.readingAgeFrom}-${item.readingAgeTo}`,
      `   ebook=$${item.suggestPriceEbook} ~${words}w ${epubKB}KB ${validated} quality=${quality.pass ? "PASS" : "FAIL"}`,
      `   folder=${folderName}`,
      "",
    );
    manifest.push(
      [
        n,
        item.draftId,
        JSON.stringify(listingTitle),
        item.primaryAudience,
        item.readingAgeFrom,
        item.readingAgeTo,
        item.suggestPriceEbook,
        folderName,
        epubKB,
        words,
        JSON.stringify(validated),
        JSON.stringify(quality.pass ? "PASS" : "FAIL"),
      ].join(","),
    );
  }

  if (KDP_HOLIDAY_QUALITY_HOLD.length) {
    master.push(
      "QUALITY HOLD (not in upload folders):",
      ...KDP_HOLIDAY_QUALITY_HOLD.map((h) => `  - #${h.draftId} ${h.title}: ${h.qualityFail}`),
      "",
    );
  }

  fs.writeFileSync(path.join(outRoot, "MASTER-LIST.txt"), master.join("\n"), "utf8");
  fs.writeFileSync(path.join(outRoot, "MANIFEST.csv"), manifest.join("\n") + "\n", "utf8");
  console.log(`\nDone OK=${ok} fail=${fail} → ${outRoot}`);
  console.log(`Quality holds listed: ${KDP_HOLIDAY_QUALITY_HOLD.length}`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
