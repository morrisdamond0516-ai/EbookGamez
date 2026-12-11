/**
 * Optional paperback interiors for the fiction batch (no AI regen).
 *   npx tsx --import ./script/load-env.ts script/export-kdp-fiction-paperbacks.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import { createPdfFromContent } from "../server/contentStudio.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { loadCoverBuffer } from "../server/bookExportPack.ts";

const BOOKS = [
  { catalogId: 620, draftId: 630, slug: "the-bookshop-on-maple-street" },
  { catalogId: 678, draftId: 629, slug: "dancing-in-the-rain-at-midnight" },
  { catalogId: 658, draftId: 635, slug: "the-house-that-remembers" },
  { catalogId: 626, draftId: 640, slug: "the-memory-merchant" },
  { catalogId: 711, draftId: 708, slug: "the-neighbors-lie" },
  { catalogId: 713, draftId: 709, slug: "the-last-upload" },
] as const;

const outRoot = path.join(process.cwd(), "tmp", "kdp-fiction-ready");

async function main() {
  for (const b of BOOKS) {
    const folder = path.join(outRoot, `${b.catalogId}-${b.slug}`);
    const paperDir = path.join(folder, "paperback");
    fs.mkdirSync(paperDir, { recursive: true });
    console.log(`\n#${b.catalogId} paperback interior`);

    const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, b.draftId)).limit(1);
    if (!draft?.content) {
      console.log("  SKIP no content");
      continue;
    }

    const coverUrl = draft.coverUrl || draft.backgroundUrl;
    const raw = await loadCoverBuffer(coverUrl);
    if (raw) {
      const prepared = await prepareKdpCovers(raw, { title: draft.title, formats: "paperback" });
      fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
      console.log(`  cover front ${prepared.paperbackWidth}x${prepared.paperbackHeight}`);
    }

    const pdfUrl = await createPdfFromContent(draft.title, draft.content);
    const abs = path.join(process.cwd(), pdfUrl.replace(/^\//, ""));
    if (fs.existsSync(abs)) {
      const dest = path.join(paperDir, `${b.slug}-interior.pdf`);
      fs.copyFileSync(abs, dest);
      console.log(`  interior ${fs.statSync(dest).size} bytes`);
    } else {
      console.log("  PDF missing on disk:", abs);
    }

    fs.writeFileSync(
      path.join(paperDir, "README.txt"),
      [
        "PAPERBACK (optional — after ebook is live)",
        "1. Upload interior PDF: *-interior.pdf",
        "2. Cover: use KDP Cover Creator with cover-front-300dpi.jpg",
        "   OR build a full wrap PDF (back + spine + front + 0.125\" bleed)",
        "3. Link paperback to the Kindle edition when prompted",
        "",
      ].join("\n"),
      "utf8",
    );
  }
  console.log("\nDone paperback prep →", outRoot);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
