/**
 * Second fiction batch for KDP (more upload inventory, no Hold titles).
 *   npx tsx --import ./script/load-env.ts script/export-kdp-fiction-batch2.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { generateDistributionEpub, validateEpubOpf } from "../server/epubGenerator.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { eq } from "drizzle-orm";

type Listing = {
  catalogId: number;
  draftId: number;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  categories: string[];
  keywords: [string, string, string, string, string, string, string];
  sexualExplicit: "No";
  readingAge: string;
  primaryAudience: string;
};

const BOOKS: Listing[] = [
  {
    catalogId: 656,
    draftId: 627,
    slug: "letters-across-the-lavender-fields",
    title: "Letters Across the Lavender Fields",
    subtitle: "A Provence Love Story",
    description:
      "In the lavender fields of Provence, letters reopen an old ache—and a second chance at love. A tender contemporary romance about distance, forgiveness, and choosing home.",
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Holidays",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "provence romance novel",
      "second chance love story",
      "lavender fields romance",
      "european romance ebook",
      "letters love story",
      "contemporary romance read",
      "emotional romance fiction",
    ],
    sexualExplicit: "No",
    readingAge: "18+",
    primaryAudience: "Adult",
  },
  {
    catalogId: 616,
    draftId: 628,
    slug: "the-lighthouse-keepers-promise",
    title: "The Lighthouse Keeper's Promise",
    subtitle: "A Coastal Romance",
    description:
      "A coastal lighthouse, a promise that never quite faded, and two people learning whether love can survive the tide. A warm small-town coastal romance.",
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Clean & Wholesome",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "coastal romance novel",
      "lighthouse love story",
      "small town romance",
      "second chance romance",
      "seaside romance ebook",
      "contemporary romance read",
      "heartfelt romance fiction",
    ],
    sexualExplicit: "No",
    readingAge: "18+",
    primaryAudience: "Adult",
  },
  {
    catalogId: 590,
    draftId: 639,
    slug: "the-last-transmission-from-colony-seven",
    title: "The Last Transmission from Colony Seven",
    subtitle: "A Deep Space Mystery",
    description:
      "A final signal from a lost colony. A crew that can’t ignore it. A deep-space mystery about survival, truth, and what humanity leaves behind among the stars.",
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction > Space Opera",
      "Books > Mystery, Thriller & Suspense > Mystery",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
    ],
    keywords: [
      "space mystery novel",
      "deep space sci fi",
      "colony sci fi thriller",
      "science fiction mystery",
      "space opera ebook",
      "first contact mystery",
      "astronaut sci fi fiction",
    ],
    sexualExplicit: "No",
    readingAge: "18+",
    primaryAudience: "Adult",
  },
  {
    catalogId: 712,
    draftId: 717,
    slug: "readathon-rivals-on-paper-street",
    title: "Readathon Rivals on Paper Street",
    subtitle: "A Bookish Romance",
    description:
      "Two rivals. One readathon. A bookish romance about competition, chemistry, and falling for the person who was never supposed to be your favorite chapter.",
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Romantic Comedy",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "bookish romance novel",
      "enemies to lovers romance",
      "readathon romance",
      "contemporary romcom ebook",
      "bookstore romance story",
      "rival romance fiction",
      "book lovers romance",
    ],
    sexualExplicit: "No",
    readingAge: "18+",
    primaryAudience: "Adult",
  },
  {
    catalogId: 710,
    draftId: 716,
    slug: "afterlight-the-astronaut",
    title: "Afterlight",
    subtitle: "The Astronaut Who Brought Back the Missing Sky",
    description:
      "When the sky goes wrong, one astronaut returns with answers that could heal the world—or break what remains. A near-future science fiction story of wonder, grief, and hope.",
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction",
      "Books > Science Fiction & Fantasy > Science Fiction > Hard Science Fiction",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
    ],
    keywords: [
      "astronaut science fiction",
      "near future sci fi",
      "hopeful science fiction",
      "space return novel",
      "apocalyptic sci fi ebook",
      "literary science fiction",
      "earth sky mystery fiction",
    ],
    sexualExplicit: "No",
    readingAge: "18+",
    primaryAudience: "Adult",
  },
  {
    catalogId: 316,
    draftId: 212,
    slug: "fated-threads",
    title: "Fated Threads",
    subtitle: "A Fantasy Romance",
    description:
      "Fate may weave the first thread—but love is what you choose to keep. A romantasy about destiny, agency, and the bonds we refuse to let go.",
    categories: [
      "Books > Romance > Fantasy",
      "Books > Science Fiction & Fantasy > Fantasy > Romantic",
      "Kindle Store > Kindle eBooks > Romance > Fantasy",
    ],
    keywords: [
      "romantasy ebook",
      "fantasy romance novel",
      "fated mates romance",
      "destiny love story",
      "magical romance fiction",
      "epic fantasy romance",
      "chosen love romantasy",
    ],
    sexualExplicit: "No",
    readingAge: "18+",
    primaryAudience: "Adult",
  },
];

const outRoot = path.join(process.cwd(), "tmp", "kdp-fiction-ready");

async function validateEpub(buf: Buffer): Promise<string[]> {
  const issues: string[] = [];
  const zip = await JSZip.loadAsync(buf);
  const opf = await zip.file("OEBPS/content.opf")?.async("string");
  if (!opf) return ["Missing content.opf"];
  issues.push(...validateEpubOpf(opf));
  const coverJpg = zip.file("OEBPS/images/cover.jpg");
  if (coverJpg) {
    const bytes = await coverJpg.async("nodebuffer");
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) issues.push("cover.jpg not real JPEG");
  }
  return issues;
}

async function main() {
  fs.mkdirSync(outRoot, { recursive: true });
  const summary: string[] = ["BATCH 2 — MORE FICTION", ""];

  for (const b of BOOKS) {
    const folder = path.join(outRoot, `${b.catalogId}-${b.slug}`);
    const ebookDir = path.join(folder, "ebook");
    fs.mkdirSync(ebookDir, { recursive: true });
    console.log(`\n#${b.catalogId} ${b.title}`);

    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, b.draftId)).limit(1);
    if (!draft?.content || draft.content.length < 5000) {
      summary.push(`#${b.catalogId} SKIP`);
      continue;
    }

    fs.writeFileSync(
      path.join(folder, "kdp-listing.txt"),
      [
        `Title: ${b.title}`,
        `Subtitle: ${b.subtitle}`,
        `Author: EbookGamez`,
        "",
        "SEXUALLY EXPLICIT CONTENT: No",
        `PRIMARY AUDIENCE: ${b.primaryAudience}`,
        `READING AGE: ${b.readingAge}`,
        "",
        "DESCRIPTION:",
        b.description,
        "",
        "CATEGORIES:",
        ...b.categories.map((c, i) => `${i + 1}. ${c}`),
        "",
        "7 KEYWORDS:",
        ...b.keywords.map((k, i) => `${i + 1}. ${k}`),
        "",
        "AI-generated text: YES — disclose",
        "AI-generated images: YES — disclose",
        "Suggest ebook price: $4.99",
        "",
      ].join("\n"),
      "utf8",
    );

    const coverUrl = draft.coverUrl || draft.backgroundUrl;
    const rawCover = await loadCoverBuffer(coverUrl);
    if (rawCover) {
      const prepared = await prepareKdpCovers(rawCover, { title: draft.title, formats: "ebook" });
      fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
    }

    const epubBuf = await generateDistributionEpub(b.draftId);
    fs.writeFileSync(path.join(ebookDir, `${b.slug}.epub`), epubBuf);
    const issues = await validateEpub(epubBuf);
    console.log(`  epub ${(epubBuf.length / 1024).toFixed(0)}KB | ${issues.length ? issues.join("; ") : "OK"}`);

    fs.writeFileSync(
      path.join(folder, "README.txt"),
      [
        "KDP ebook upload",
        `1. ${b.slug}.epub`,
        "2. cover-front-kdp.jpg",
        "3. Paste kdp-listing.txt",
        "4. Sexually explicit: No",
        `5. Audience: ${b.primaryAudience} / Reading age ${b.readingAge}`,
        "6. Disclose AI text + images",
        "",
      ].join("\n"),
      "utf8",
    );

    summary.push(`#${b.catalogId} ${b.title} | ${(epubBuf.length / 1024).toFixed(0)}KB | ${issues.length ? issues.join("; ") : "OK"}`);
  }

  // Also write audience answers for batch 1
  fs.writeFileSync(
    path.join(outRoot, "KDP-AUDIENCE-ANSWERS.txt"),
    [
      "KDP FORM ANSWERS — FICTION BATCHES",
      "=================================",
      "",
      "For ALL fiction in this pack (batch 1 + 2):",
      "  Sexually explicit content?  NO",
      "  Primary audience?           Adult",
      "  Reading age?                18+  (Adult)",
      "",
      "Notes:",
      "- Romance titles are emotional/romantic, not erotica.",
      "- Horror / thriller / sci-fi may include violence or tension; that is NOT the same as sexually explicit.",
      "- Do NOT mark these as children's books.",
      "",
      "BATCH 1:",
      "620 Bookshop on Maple Street — No / Adult 18+",
      "678 Dancing in the Rain — No / Adult 18+",
      "658 House That Remembers — No / Adult 18+ (horror violence possible)",
      "626 Memory Merchant — No / Adult 18+",
      "711 Neighbor's Lie — No / Adult 18+",
      "713 Last Upload — No / Adult 18+",
      "",
      "BATCH 2:",
      ...BOOKS.map((b) => `${b.catalogId} ${b.title} — No / Adult 18+`),
      "",
    ].join("\n"),
    "utf8",
  );

  fs.writeFileSync(path.join(outRoot, "UPLOAD-ORDER-BATCH2.txt"), summary.join("\n"), "utf8");
  console.log("\nDone", outRoot);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
