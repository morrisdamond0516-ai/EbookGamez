/**
 * Package KDP_UPLOAD_NOW queue (30–50 fiction) + write FIX_LATER tracker.
 *   npx tsx --import ./script/load-env.ts script/export-kdp-upload-now.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { generateDistributionEpub, validateEpubOpf } from "../server/epubGenerator.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import {
  KDP_UPLOAD_NOW,
  KDP_FIX_LATER,
  KDP_FICTION_DEFAULTS,
} from "../shared/kdpQueues.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-upload-now");
const d = KDP_FICTION_DEFAULTS;

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 52);
}

function genreCategories(genre: string): string[] {
  const g = genre.toLowerCase();
  if (g.includes("romance")) {
    return [
      "Books > Romance > Contemporary",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
      "Books > Literature & Fiction > Genre Fiction",
    ];
  }
  if (g.includes("horror")) {
    return [
      "Books > Mystery, Thriller & Suspense > Thrillers > Psychological",
      "Books > Literature & Fiction > Horror",
      "Kindle Store > Kindle eBooks > Literature & Fiction > Horror",
    ];
  }
  if (g.includes("mystery") || g.includes("thriller")) {
    return [
      "Books > Mystery, Thriller & Suspense > Thrillers",
      "Books > Mystery, Thriller & Suspense > Mystery",
      "Kindle Store > Kindle eBooks > Mystery, Thriller & Suspense",
    ];
  }
  if (g.includes("fantasy")) {
    return [
      "Books > Science Fiction & Fantasy > Fantasy",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
      "Books > Literature & Fiction > Genre Fiction",
    ];
  }
  if (g.includes("science") || g.includes("dystopian")) {
    return [
      "Books > Science Fiction & Fantasy > Science Fiction",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
      "Books > Literature & Fiction > Genre Fiction",
    ];
  }
  if (g.includes("historical")) {
    return [
      "Books > Literature & Fiction > Historical Fiction",
      "Books > Mystery, Thriller & Suspense > Thrillers > Historical",
      "Kindle Store > Kindle eBooks > Literature & Fiction > Historical Fiction",
    ];
  }
  return [
    "Books > Literature & Fiction",
    "Kindle Store > Kindle eBooks > Literature & Fiction",
    "Books > Literature & Fiction > Genre Fiction",
  ];
}

function keywordsFromTitle(title: string, genre: string): string[] {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 4)
    .join(" ");
  const g = genre.toLowerCase();
  const pool = [
    `${base} novel`,
    `${g} ebook`,
    `kindle ${g}`.slice(0, 40),
    "adult fiction novel",
    "bingeable story ebook",
    "page turner fiction",
    "new release fiction",
  ];
  return pool.map((k) => k.slice(0, 48));
}

async function validateEpub(buf: Buffer): Promise<string[]> {
  const issues: string[] = [];
  const zip = await JSZip.loadAsync(buf);
  const opf = await zip.file("OEBPS/content.opf")?.async("string");
  if (!opf) return ["missing content.opf"];
  issues.push(...validateEpubOpf(opf));
  const cover = zip.file("OEBPS/images/cover.jpg");
  if (cover) {
    const b = await cover.async("nodebuffer");
    if (b[0] !== 0xff || b[1] !== 0xd8) issues.push("cover.jpg not JPEG");
  } else {
    issues.push("no embedded cover.jpg");
  }
  let words = 0;
  for (const [name, file] of Object.entries(zip.files)) {
    if (!name.includes("/chapters/") || file.dir) continue;
    const html = await file.async("string");
    words += html.replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length;
  }
  if (words < 20000) issues.push(`thin epub words=${words}`);
  return issues;
}

async function main() {
  fs.mkdirSync(outRoot, { recursive: true });
  const manifest: string[] = [
    "index,draftId,catalogId,title,folder,epubKB,wordsApprox,validated,sexuallyExplicit,ageFrom,ageTo",
  ];
  const uploadList: string[] = [
    "KDP UPLOAD NOW — COMPLETELY READY FICTION",
    "========================================",
    `Count: ${KDP_UPLOAD_NOW.length}`,
    `Sexually explicit: ${d.sexuallyExplicit}`,
    `Audience: ${d.primaryAudience}`,
    `Reading age: ${d.readingAgeFrom} to ${d.readingAgeTo}`,
    `AI text/images: disclose YES`,
    "",
  ];

  let ok = 0;
  let fail = 0;
  let i = 0;

  for (const item of KDP_UPLOAD_NOW) {
    i++;
    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    const title = draft?.title || item.title;
    const folderName = `${String(i).padStart(2, "0")}-${slugify(title)}`;
    const folder = path.join(outRoot, folderName);
    const ebookDir = path.join(folder, "ebook");
    fs.mkdirSync(ebookDir, { recursive: true });

    console.log(`\n[${i}/${KDP_UPLOAD_NOW.length}] draft ${item.draftId} ${title.slice(0, 60)}`);

    if (!draft?.content || draft.content.length < 5000) {
      console.log("  FAIL no manuscript");
      fail++;
      uploadList.push(`${i}. FAIL draft ${item.draftId} — no manuscript`);
      continue;
    }

    const words = draft.content.trim().split(/\s+/).filter(Boolean).length;
    const cats = genreCategories(draft.genre || item.genre);
    const kws = keywordsFromTitle(title, draft.genre || item.genre);

    fs.writeFileSync(
      path.join(folder, "kdp-listing.txt"),
      [
        `Title: ${title}`,
        `Author: EbookGamez`,
        "",
        `SEXUALLY EXPLICIT CONTENT: ${d.sexuallyExplicit}`,
        `PRIMARY AUDIENCE: ${d.primaryAudience}`,
        `READING AGE (FROM–TO): ${d.readingAgeFrom} to ${d.readingAgeTo}`,
        `  KDP Minimum age: ${d.readingAgeFrom}`,
        `  KDP Maximum age: ${d.readingAgeTo}`,
        "",
        "DESCRIPTION:",
        (draft.description || `${title} — a complete ${draft.genre || item.genre} novel.`).slice(0, 4000),
        "",
        "CATEGORIES:",
        ...cats.map((c, n) => `${n + 1}. ${c}`),
        "",
        "7 KEYWORDS:",
        ...kws.slice(0, 7).map((k, n) => `${n + 1}. ${k}`),
        "",
        `Suggested ebook price: $${d.suggestPriceEbook}`,
        "AI-generated text: YES — disclose",
        "AI-generated images: YES — disclose",
        `Draft ID: ${item.draftId}`,
        item.catalogId != null ? `Catalog ID: ${item.catalogId}` : "Catalog ID: (resolve by title on live site)",
        "",
      ].join("\n"),
      "utf8",
    );

    const coverUrl = draft.coverUrl || draft.backgroundUrl;
    const raw = await loadCoverBuffer(coverUrl);
    if (raw) {
      const prepared = await prepareKdpCovers(raw, { title, formats: "ebook" });
      fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
    }

    let epubKB = 0;
    let validated = "FAIL";
    try {
      const epubBuf = await generateDistributionEpub(item.draftId);
      const epubName = `${slugify(title)}.epub`;
      fs.writeFileSync(path.join(ebookDir, epubName), epubBuf);
      epubKB = Math.round(epubBuf.length / 1024);
      const issues = await validateEpub(epubBuf);
      validated = issues.length ? issues.join("; ") : "OK";
      console.log(`  ${epubKB}KB words~${words} ${validated}`);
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
        "UPLOAD TO KDP",
        "1. ebook/*.epub = manuscript",
        "2. ebook/cover-front-kdp.jpg = cover (FRONT ONLY)",
        "3. Paste kdp-listing.txt",
        `4. Sexually explicit: ${d.sexuallyExplicit}`,
        `5. Reading age: ${d.readingAgeFrom} to ${d.readingAgeTo}`,
        "6. Disclose AI text + images",
        "",
      ].join("\n"),
      "utf8",
    );

    manifest.push(
      [
        i,
        item.draftId,
        item.catalogId ?? "",
        JSON.stringify(title),
        folderName,
        epubKB,
        words,
        JSON.stringify(validated),
        d.sexuallyExplicit,
        d.readingAgeFrom,
        d.readingAgeTo,
      ].join(","),
    );

    uploadList.push(
      `${i}. ${title}`,
      `   folder: ${folderName} | ~${words} words | ${epubKB}KB | ${validated}`,
      "",
    );
  }

  // FIX LATER tracker
  const fixLines = [
    "KDP FIX LATER QUEUE (do not upload yet)",
    "======================================",
    "Tracked in code: shared/kdpQueues.ts → KDP_FIX_LATER",
    "Resume only when you pick an item. Monthly scans should not invent new work outside this list.",
    "",
    ...KDP_FIX_LATER.map(
      (x, n) =>
        `${n + 1}. ${x.title}\n   draft=${x.draftId} catalog=${x.catalogId ?? "?"} | ${x.genre}\n   WHY: ${x.reason}\n`,
    ),
  ];
  fs.writeFileSync(path.join(outRoot, "FIX-LATER.txt"), fixLines.join("\n"), "utf8");
  fs.writeFileSync(path.join(outRoot, "UPLOAD-NOW.txt"), uploadList.join("\n"), "utf8");
  fs.writeFileSync(path.join(outRoot, "MANIFEST.csv"), manifest.join("\n") + "\n", "utf8");
  fs.writeFileSync(
    path.join(outRoot, "KDP-AUDIENCE.txt"),
    [
      "For EVERY book in UPLOAD-NOW:",
      `Sexually explicit: ${d.sexuallyExplicit}`,
      `Primary audience: ${d.primaryAudience}`,
      `Reading age from–to: ${d.readingAgeFrom} to ${d.readingAgeTo}`,
      `  Minimum age: ${d.readingAgeFrom}`,
      `  Maximum age: ${d.readingAgeTo}`,
      "",
    ].join("\n"),
    "utf8",
  );

  // Mirror fix-later into docs for the app/team
  fs.mkdirSync(path.join(process.cwd(), "docs"), { recursive: true });
  fs.writeFileSync(
    path.join(process.cwd(), "docs", "kdp-queues.md"),
    [
      "# KDP queues",
      "",
      "## Upload now",
      `See \`tmp/kdp-upload-now/\` (${KDP_UPLOAD_NOW.length} fiction titles).`,
      "Source of truth: `shared/kdpQueues.ts` → `KDP_UPLOAD_NOW`.",
      "",
      "## Fix later",
      "Source of truth: `shared/kdpQueues.ts` → `KDP_FIX_LATER`.",
      "",
      ...KDP_FIX_LATER.map((x) => `- **${x.title}** — ${x.reason}`),
      "",
    ].join("\n"),
    "utf8",
  );

  console.log(`\nOK-ish: ${ok}  issues: ${fail}  → ${outRoot}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
