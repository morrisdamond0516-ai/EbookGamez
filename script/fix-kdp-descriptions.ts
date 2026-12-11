/**
 * Rebuild clean KDP descriptions for all upload-now books.
 * Strips ---PROD_SYNC--- junk and writes real blurbs into each kdp-listing.txt.
 *
 *   npx tsx --import ./script/load-env.ts script/fix-kdp-descriptions.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { eq, sql } from "drizzle-orm";
import { KDP_UPLOAD_NOW, KDP_FICTION_DEFAULTS } from "../shared/kdpQueues.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-upload-now");
const d = KDP_FICTION_DEFAULTS;

function stripJunk(s: string): string {
  return (s || "")
    .replace(/---PROD_SYNC---[\s\S]*?---END_PROD_SYNC---/gi, "")
    .replace(/---QUALITY_DEFERRAL---[\s\S]*?---END_QUALITY_DEFERRAL---/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function findFolder(index: number): string | null {
  const prefix = String(index).padStart(2, "0") + "-";
  const dirs = fs.readdirSync(outRoot, { withFileTypes: true }).filter((x) => x.isDirectory() && x.name.startsWith(prefix));
  return dirs[0] ? path.join(outRoot, dirs[0].name) : null;
}

function blurbFromContent(title: string, genre: string, content: string): string {
  // Prefer first meaningful prose paragraph after title
  const plain = content
    .replace(/^#.+$/gm, "")
    .replace(/\[ILLUSTRATION:[^\]]*\]/gi, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Find a sentence-ish hook from early text
  const early = plain.slice(0, 1200);
  const sentences = early.split(/(?<=[.!?])\s+/).filter((s) => s.length > 40 && !/^chapter\b/i.test(s));
  const hook = sentences.slice(0, 3).join(" ").trim();

  const g = genre || "fiction";
  let pitch = "";
  if (/romance/i.test(g)) {
    pitch = `A complete ${g.toLowerCase()} novel about desire, choice, and the kind of connection that refuses to stay buried.`;
  } else if (/horror/i.test(g)) {
    pitch = `A complete ${g.toLowerCase()} novel of dread, secrets, and what waits when the ordinary world cracks open.`;
  } else if (/mystery|thriller/i.test(g)) {
    pitch = `A complete ${g.toLowerCase()} novel of suspense, buried truths, and the cost of looking closer.`;
  } else if (/science|fantasy|dystopian/i.test(g)) {
    pitch = `A complete ${g.toLowerCase()} novel of high stakes, strange worlds, and characters who must change—or break.`;
  } else {
    pitch = `A complete ${g.toLowerCase()} novel with a full story arc from first page to last.`;
  }

  const body = hook.length > 120 ? hook : pitch;
  // Keep Amazon description useful but not spammy
  return `${body}\n\n${pitch}\n\nPerfect for readers who want an immersive, bingeable ${g.toLowerCase()} story.`.slice(0, 3800);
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
      "Books > Literature & Fiction > Horror",
      "Books > Mystery, Thriller & Suspense > Thrillers > Psychological",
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

function keywords(title: string, genre: string): string[] {
  const g = genre.toLowerCase().split(/[^a-z]+/).filter(Boolean)[0] || "fiction";
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 3)
    .join(" ");
  return [
    `${words} novel`.trim(),
    `${g} ebook`,
    `kindle ${g}`,
    "adult fiction novel",
    "bingeable story ebook",
    `${g} page turner`,
    "complete novel ebook",
  ].map((k) => k.slice(0, 48));
}

async function main() {
  const master: string[] = [
    "CLEAN DESCRIPTIONS — UPLOAD THESE",
    "=================================",
    "Do NOT paste PROD_SYNC blocks into Amazon.",
    "Title on KDP: use the exact Title line only (do not repeat subtitle fragments).",
    "",
  ];

  let i = 0;
  let fixed = 0;
  for (const item of KDP_UPLOAD_NOW) {
    i++;
    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.draftId)).limit(1);
    if (!draft) {
      master.push(`${i}. MISSING draft ${item.draftId}`);
      continue;
    }
    const title = draft.title;
    const genre = draft.genre || item.genre;
    let desc = stripJunk(draft.description || "");
    if (desc.length < 80) {
      // try catalog book description
      const [b] = await db
        .select()
        .from(books)
        .where(sql`${books.title} ilike ${title.slice(0, 40) + "%"}`)
        .limit(1);
      desc = stripJunk(b?.description || "");
    }
    if (desc.length < 80) {
      desc = blurbFromContent(title, genre, draft.content || "");
    }

    const folder = findFolder(i);
    if (!folder) {
      master.push(`${i}. ${title} — no folder`);
      continue;
    }

    const pubDate =
      (draft as any).publishedAt
        ? new Date((draft as any).publishedAt).toISOString().slice(0, 10)
        : (draft as any).createdAt
          ? new Date((draft as any).createdAt).toISOString().slice(0, 10)
          : "";

    const cats = genreCategories(genre);
    const kws = keywords(title, genre);

    const listing = [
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
      desc,
      "",
      "CATEGORIES:",
      ...cats.map((c, n) => `${n + 1}. ${c}`),
      "",
      "7 KEYWORDS:",
      ...kws.map((k, n) => `${n + 1}. ${k}`),
      "",
      `Suggested ebook price: $${d.suggestPriceEbook}`,
      "Suggested paperback price: $16.99",
      "AI-generated text: YES — disclose",
      "AI-generated images: YES — disclose",
      `Draft ID: ${item.draftId}`,
      item.catalogId != null ? `Catalog ID: ${item.catalogId}` : "Catalog ID: (resolve by title)",
      "",
      "ORIGINAL PUBLICATION DATE (EbookGamez): " + pubDate,
      "KDP choice: My book was previously published",
      "Enter date: " + pubDate,
      "",
      "--- KDP FORM DEFAULTS ---",
      "ROYALTY PLAN ebook: 70%",
      "LIST PRICE ebook USD: $4.99",
      "PAPERBACK: B&W interior, 6x9, Matte, ~$16.99",
      "DRM: Yes",
      "LOW-CONTENT: No",
      "LARGE-PRINT: No",
      "ACCESSIBILITY IMAGES: I don't know...",
      "",
      "EBOOK FILES:",
      "  Manuscript: ebook/*.epub",
      "  Cover: ebook/cover-front-kdp.jpg",
      "",
      "PAPERBACK FILES:",
      "  Interior: paperback/interior.pdf",
      "  Cover wrap PDF: paperback/cover-wrap-print-ready.pdf",
      "",
    ].join("\n");

    fs.writeFileSync(path.join(folder, "kdp-listing.txt"), listing, "utf8");
    fs.writeFileSync(path.join(folder, "DESCRIPTION-ONLY.txt"), desc + "\n", "utf8");

    master.push(`${String(i).padStart(2, "0")}. ${title}`);
    master.push(`    descChars=${desc.length}`);
    master.push(`    ${desc.slice(0, 160).replace(/\n/g, " ")}...`);
    master.push("");
    fixed++;
    console.log(`[${i}] ${title.slice(0, 50)} desc=${desc.length}`);
  }

  fs.writeFileSync(path.join(outRoot, "DESCRIPTIONS-FIXED.txt"), master.join("\n"), "utf8");
  fs.mkdirSync(path.join(process.cwd(), "docs"), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), "docs", "kdp-descriptions-fixed.txt"), master.join("\n"), "utf8");

  // Forbidden Chemistry spotlight
  const fc = findFolder(15);
  if (fc) {
    console.log("\n=== Forbidden Chemistry DESCRIPTION ===\n");
    console.log(fs.readFileSync(path.join(fc, "DESCRIPTION-ONLY.txt"), "utf8"));
  }

  console.log(`\nFixed ${fixed}/${KDP_UPLOAD_NOW.length}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
