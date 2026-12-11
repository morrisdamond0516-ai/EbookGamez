/**
 * One master list + paperback cover assets (front @ 300 DPI for Cover Creator).
 * Explains why ebook front JPG cannot be uploaded as paperback wrap cover.
 *
 *   npx tsx --import ./script/load-env.ts script/build-kdp-master-list.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { KDP_UPLOAD_NOW, KDP_FIX_LATER, KDP_FICTION_DEFAULTS } from "../shared/kdpQueues.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-upload-now");
const d = KDP_FICTION_DEFAULTS;

function fmt(dte: Date | string | null | undefined): string {
  if (!dte) return "";
  const dt = typeof dte === "string" ? new Date(dte) : dte;
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10);
}

function findFolder(index: number): string | null {
  const prefix = String(index).padStart(2, "0") + "-";
  const dirs = fs.readdirSync(outRoot, { withFileTypes: true }).filter((x) => x.isDirectory() && x.name.startsWith(prefix));
  return dirs[0] ? path.join(outRoot, dirs[0].name) : null;
}

async function main() {
  fs.mkdirSync(outRoot, { recursive: true });

  const csvHeader = [
    "index",
    "draftId",
    "catalogId",
    "title",
    "genre",
    "folder",
    "ebookManuscript",
    "ebookCover",
    "paperbackCoverFront300dpi",
    "paperbackCoverHow",
    "sexuallyExplicit",
    "audience",
    "readingAgeFrom",
    "readingAgeTo",
    "originalPublicationDate",
    "previouslyPublished",
    "royaltyPlan",
    "listPriceUSD",
    "drm",
    "aiText",
    "aiImages",
    "lowContent",
    "largePrint",
    "accessibilityImages",
  ].join(",");

  const csvRows: string[] = [csvHeader];
  const md: string[] = [
    "# KDP Master Upload List (all details in one place)",
    "",
    "## Ebook vs paperback covers (important)",
    "",
    "- **Ebook cover:** FRONT ONLY JPG → `ebook/cover-front-kdp.jpg` (this is what you already uploaded).",
    "- **Paperback cover:** KDP does **NOT** accept a front-only JPG as the paperback cover file.",
    "- Paperback needs either:",
    "  1. **KDP Cover Creator** (recommended) — upload `paperback/cover-front-300dpi.jpg` as the front image, or",
    "  2. A full **wrap PDF** (back + spine + front + 0.125\" bleed).",
    "",
    "That is why EPUB worked but paperback cover upload did not with the same file.",
    "",
    "## Defaults for every book below",
    "",
    `| Field | Value |`,
    `|---|---|`,
    `| Sexually explicit | ${d.sexuallyExplicit} |`,
    `| Audience | ${d.primaryAudience} |`,
    `| Reading age | ${d.readingAgeFrom} to ${d.readingAgeTo} |`,
    `| Royalty | 70% |`,
    `| List price (USD) | $${d.suggestPriceEbook} |`,
    `| DRM | Yes, apply DRM |`,
    `| AI text / images | Disclose YES |`,
    `| Low-content | No (unchecked) |`,
    `| Large-print | No (unchecked) |`,
    `| Accessibility images | I don't know… |`,
    `| Publication | Previously published (use date per row) |`,
    "",
    "## Upload-now books",
    "",
  ];

  const txt: string[] = [
    "KDP MASTER LIST — ALL DETAILS",
    "=============================",
    "",
    "PAPERBACK COVER RULE:",
    "  Do NOT upload ebook/cover-front-kdp.jpg as the paperback cover.",
    "  Use KDP Cover Creator + paperback/cover-front-300dpi.jpg",
    "  OR a full wrap PDF (back+spine+front).",
    "",
    `Defaults: Explicit=${d.sexuallyExplicit}; Audience=${d.primaryAudience}; Age ${d.readingAgeFrom}-${d.readingAgeTo};`,
    `Royalty=70%; Price=$${d.suggestPriceEbook}; DRM=Yes; AI disclose=Yes; Low-content=No; Large-print=No`,
    "",
  ];

  let i = 0;
  for (const item of KDP_UPLOAD_NOW) {
    i++;
    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    const title = draft?.title || item.title;
    const folder = findFolder(i);
    const folderName = folder ? path.basename(folder) : `(missing folder ${i})`;
    const pubDate = fmt((draft as any)?.publishedAt) || fmt((draft as any)?.createdAt) || "SEE PUBLICATION-DATES.txt";

    let ebookMs = "";
    let ebookCover = "";
    let paperCover = "";
    if (folder) {
      const ebookDir = path.join(folder, "ebook");
      const paperDir = path.join(folder, "paperback");
      fs.mkdirSync(paperDir, { recursive: true });

      const epubs = fs.existsSync(ebookDir) ? fs.readdirSync(ebookDir).filter((f) => f.endsWith(".epub")) : [];
      const covers = fs.existsSync(ebookDir) ? fs.readdirSync(ebookDir).filter((f) => f.startsWith("cover-front-kdp")) : [];
      ebookMs = epubs[0] || "";
      ebookCover = covers[0] || "";

      // Build paperback front @ 300dpi from draft cover
      const coverUrl = draft?.coverUrl || draft?.backgroundUrl;
      const raw = await loadCoverBuffer(coverUrl);
      if (raw) {
        const prepared = await prepareKdpCovers(raw, { title, formats: "paperback", trim: "6x9" });
        fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
        paperCover = "cover-front-300dpi.jpg";
      } else if (ebookCover && fs.existsSync(path.join(ebookDir, ebookCover))) {
        const raw2 = fs.readFileSync(path.join(ebookDir, ebookCover));
        const prepared = await prepareKdpCovers(raw2, { title, formats: "paperback", trim: "6x9" });
        fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
        paperCover = "cover-front-300dpi.jpg";
      }

      fs.writeFileSync(
        path.join(paperDir, "HOW-TO-PAPERBACK-COVER.txt"),
        [
          "WHY YOUR EBOOK COVER FILE WAS REJECTED FOR PAPERBACK",
          "===================================================",
          "Ebook cover = FRONT ONLY image (JPG).",
          "Paperback cover = FULL WRAP (back + spine + front) as one PDF,",
          "OR use Amazon's Cover Creator tool.",
          "",
          "EASIEST PATH (recommended):",
          "1. In KDP paperback setup, choose Cover Creator (or Upload a cover you already have → Cover Creator).",
          "2. Use this front image: cover-front-300dpi.jpg (6x9 @ 300 DPI front panel).",
          "3. Add title/author to match the form exactly.",
          "4. Let KDP build spine/back.",
          "",
          "DO NOT upload ebook/cover-front-kdp.jpg as the paperback cover PDF.",
          "",
          "Interior manuscript for paperback is a separate PDF (generate later if needed).",
          "You can publish ebook first, then add paperback linked to the same title.",
          "",
        ].join("\n"),
        "utf8",
      );

      // Enrich listing with full standard block
      const listingPath = path.join(folder, "kdp-listing.txt");
      if (fs.existsSync(listingPath)) {
        let listing = fs.readFileSync(listingPath, "utf8");
        if (!listing.includes("ROYALTY PLAN")) {
          listing =
            listing.trimEnd() +
            [
              "",
              "--- KDP FORM DEFAULTS ---",
              `ROYALTY PLAN: 70%`,
              `LIST PRICE (Amazon.com USD): $${d.suggestPriceEbook}`,
              `DRM: Yes, apply Digital Rights Management`,
              `LOW-CONTENT BOOK: No (do not check)`,
              `LARGE-PRINT BOOK: No (do not check)`,
              `ACCESSIBILITY IMAGES: I don't know if my informative images include alternative text...`,
              `SEXUALLY EXPLICIT: ${d.sexuallyExplicit}`,
              `PRIMARY AUDIENCE: ${d.primaryAudience}`,
              `READING AGE FROM–TO: ${d.readingAgeFrom} to ${d.readingAgeTo}`,
              `PREVIOUSLY PUBLISHED: Yes`,
              `ORIGINAL PUBLICATION DATE: ${pubDate}`,
              "",
              "EBOOK FILES:",
              `  Manuscript: ebook/${ebookMs}`,
              `  Cover: ebook/${ebookCover}`,
              "",
              "PAPERBACK COVER:",
              `  Front for Cover Creator: paperback/${paperCover || "cover-front-300dpi.jpg"}`,
              `  Read: paperback/HOW-TO-PAPERBACK-COVER.txt`,
              `  Do NOT upload the ebook front JPG as paperback wrap cover.`,
              "",
            ].join("\n");
          fs.writeFileSync(listingPath, listing, "utf8");
        }
      }
    }

    console.log(`[${i}] ${title.slice(0, 50)} paperCover=${paperCover || "MISSING"}`);

    csvRows.push(
      [
        i,
        item.draftId,
        item.catalogId ?? "",
        JSON.stringify(title),
        JSON.stringify(draft?.genre || item.genre),
        folderName,
        ebookMs,
        ebookCover,
        paperCover,
        "Cover Creator + front 300dpi JPG (NOT ebook front as wrap PDF)",
        d.sexuallyExplicit,
        d.primaryAudience,
        d.readingAgeFrom,
        d.readingAgeTo,
        pubDate,
        "Yes",
        "70%",
        d.suggestPriceEbook,
        "Yes",
        "Yes",
        "Yes",
        "No",
        "No",
        "I don't know",
      ].join(","),
    );

    md.push(`### ${i}. ${title}`);
    md.push("");
    md.push(`- Folder: \`tmp/kdp-upload-now/${folderName}/\``);
    md.push(`- Draft ID: ${item.draftId}` + (item.catalogId != null ? ` · Catalog: ${item.catalogId}` : ""));
    md.push(`- Genre: ${draft?.genre || item.genre}`);
    md.push(`- Original publication date: **${pubDate}**`);
    md.push(`- Ebook: \`ebook/${ebookMs}\` + \`ebook/${ebookCover}\``);
    md.push(`- Paperback cover: \`paperback/${paperCover || "cover-front-300dpi.jpg"}\` via **Cover Creator**`);
    md.push(`- Explicit: ${d.sexuallyExplicit} · Age: ${d.readingAgeFrom}–${d.readingAgeTo} · Price: $${d.suggestPriceEbook} · DRM: Yes · Royalty: 70%`);
    md.push("");

    txt.push(
      `${String(i).padStart(2, "0")}. ${title}`,
      `    date=${pubDate} | draft=${item.draftId} | folder=${folderName}`,
      `    ebook: ${ebookMs} + ${ebookCover}`,
      `    paperback cover: ${paperCover} → use Cover Creator (not ebook JPG as wrap)`,
      `    explicit=${d.sexuallyExplicit}; age=${d.readingAgeFrom}-${d.readingAgeTo}; price=$${d.suggestPriceEbook}; DRM=Yes; royalty=70%`,
      "",
    );
  }

  txt.push("", "FIX LATER (do not upload)", "-------------------------", "");
  for (const x of KDP_FIX_LATER) {
    txt.push(`- ${x.title} — ${x.reason}`);
  }

  md.push("## Fix later", "");
  for (const x of KDP_FIX_LATER) {
    md.push(`- **${x.title}** — ${x.reason}`);
  }

  fs.writeFileSync(path.join(outRoot, "MASTER-LIST.csv"), csvRows.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(outRoot, "MASTER-LIST.txt"), txt.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(outRoot, "PAPERBACK-COVER-README.txt"), md.slice(0, 20).join("\n") + "\n", "utf8");

  const docsDir = path.join(process.cwd(), "docs");
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(path.join(docsDir, "kdp-master-upload-list.md"), md.join("\n") + "\n", "utf8");
  fs.writeFileSync(path.join(docsDir, "kdp-master-upload-list.csv"), csvRows.join("\n") + "\n", "utf8");

  console.log("\nWrote MASTER-LIST in tmp/kdp-upload-now and docs/");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
