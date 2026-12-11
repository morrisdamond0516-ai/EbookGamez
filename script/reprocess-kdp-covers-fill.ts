/**
 * Re-run KDP cover prep with fill (no letterbox) + matte trim for an existing pack.
 *
 *   npx tsx script/reprocess-kdp-covers-fill.ts tmp/kdp-upload-now
 *   npx tsx script/reprocess-kdp-covers-fill.ts tmp/kids-kdp-review
 */
import fs from "fs";
import path from "path";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";

const root = path.resolve(process.argv[2] || "tmp/kdp-upload-now");
if (!fs.existsSync(root)) {
  console.error("Missing folder:", root);
  process.exit(1);
}

async function findOriginal(dir: string): Promise<string | null> {
  const ebook = path.join(dir, "ebook");
  if (!fs.existsSync(ebook)) return null;
  const names = fs.readdirSync(ebook);
  const prefer = [
    "cover-front-original.png",
    "cover-front-original.jpg",
    "cover-front-original.jpeg",
    "cover-front-original.webp",
  ];
  for (const n of prefer) {
    const p = path.join(ebook, n);
    if (fs.existsSync(p)) return p;
  }
  // fall back: any non-kdp cover image, else the current kdp jpg as source
  const imgs = names.filter((n) => /\.(png|jpe?g|webp)$/i.test(n));
  const nonKdp = imgs.find((n) => !/cover-front-kdp/i.test(n) && !/300dpi/i.test(n));
  if (nonKdp) return path.join(ebook, nonKdp);
  const kdp = imgs.find((n) => /cover-front-kdp\.jpg$/i.test(n));
  return kdp ? path.join(ebook, kdp) : null;
}

async function main() {
  const dirs = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(root, d.name));

  let ok = 0;
  let skip = 0;
  for (const dir of dirs) {
    const src = await findOriginal(dir);
    if (!src) {
      skip++;
      continue;
    }
    const title = path.basename(dir);
    const raw = fs.readFileSync(src);
    const prepared = await prepareKdpCovers(raw, { title, formats: "ebook" });
    const ebookDir = path.join(dir, "ebook");
    fs.mkdirSync(ebookDir, { recursive: true });
    fs.writeFileSync(path.join(ebookDir, "cover-front-kdp.jpg"), prepared.ebookJpg);
    if (prepared.paperbackJpg) {
      fs.writeFileSync(path.join(ebookDir, "cover-front-300dpi.jpg"), prepared.paperbackJpg);
    }
    fs.writeFileSync(path.join(ebookDir, "COVER-DIMENSIONS.txt"), prepared.reportText, "utf8");
    console.log(
      path.basename(dir),
      prepared.matteTrimmed ? "matte-trimmed" : "ok",
      `${prepared.ebookWidth}x${prepared.ebookHeight}`,
    );
    ok++;
  }
  console.log(`\nReprocessed ${ok}, skipped ${skip} → ${root}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
