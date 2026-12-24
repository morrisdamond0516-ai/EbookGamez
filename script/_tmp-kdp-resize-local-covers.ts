/**
 * Find local cover files for KDP pack books and write KDP-sized JPGs into tmp/kdp-pack.
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { books, draftEbooks } from "../shared/schema";
import { eq, sql } from "drizzle-orm";
import { loadCoverBuffer } from "../server/bookExportPack.ts";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";
import { KDP_PACK_BOOKS } from "../shared/kdpBookPack.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-pack");

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

async function main() {
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < KDP_PACK_BOOKS.length; i++) {
    const listing = KDP_PACK_BOOKS[i];
    const folder = `${String(i + 1).padStart(2, "0")}-${slugify(listing.title)}`;
    const dir = path.join(outRoot, folder);
    const ebookDir = path.join(dir, "ebook");
    const paperDir = path.join(dir, "paperback");
    fs.mkdirSync(ebookDir, { recursive: true });
    fs.mkdirSync(paperDir, { recursive: true });

    const [book] = await db.select().from(books).where(eq(books.id, listing.catalogId)).limit(1);
    const drafts = await db
      .select()
      .from(draftEbooks)
      .where(sql`${draftEbooks.title} ilike ${"%" + listing.title.slice(0, 24).replace(/[%_]/g, "") + "%"}`)
      .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
      .limit(3);

    const coverUrl =
      drafts.find((d) => d.coverUrl || d.backgroundUrl)?.coverUrl ||
      drafts.find((d) => d.backgroundUrl)?.backgroundUrl ||
      book?.coverUrl ||
      null;

    if (!coverUrl) {
      console.log(`#${listing.catalogId} no local cover URL`);
      fail++;
      continue;
    }

    const buf = await loadCoverBuffer(coverUrl);
    if (!buf) {
      console.log(`#${listing.catalogId} cover load failed: ${coverUrl}`);
      fail++;
      continue;
    }

    const ext = coverUrl.toLowerCase().includes(".png") ? ".png" : ".jpg";
    fs.writeFileSync(path.join(ebookDir, `cover-front-original${ext}`), buf);
    fs.writeFileSync(path.join(paperDir, `cover-front-original${ext}`), buf);

    const prepared = await prepareKdpCovers(buf, {
      title: listing.title,
      formats: listing.formats,
    });
    fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
    fs.writeFileSync(path.join(paperDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
    fs.writeFileSync(path.join(dir, "COVER-DIMENSIONS.txt"), prepared.reportText, "utf8");
    console.log(
      `#${listing.catalogId} OK src blockers=${prepared.source.blockers.length} → ${prepared.ebookWidth}×${prepared.ebookHeight} / ${prepared.paperbackWidth}×${prepared.paperbackHeight}`,
    );
    ok++;
  }
  console.log(`\nResized covers: ${ok} ok, ${fail} missing`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
