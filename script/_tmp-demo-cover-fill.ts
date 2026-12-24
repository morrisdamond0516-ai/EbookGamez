/**
 * Before/after demo: letterbox vs fill + matte trim.
 *   npx tsx script/_tmp-demo-cover-fill.ts
 */
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { prepareKdpCovers } from "../server/kdpCoverPrepare.ts";

const samples = [
  "tmp/kids-kdp-review/725-Captain-Whiskers-and-the-Pirate-Moon.png",
  "tmp/kids-kdp-review/696-The-Secret-Library-Under-the-Stairs-A-C.png",
  "tmp/kids-kdp-review/723-The-Clockwork-Forest.png",
  "tmp/kids-kdp-review/724-Luna-Ortiz-and-the-Unbuttoning-Stars.png",
];

const out = path.join("tmp", "kids-kdp-review", "border-fix-demo");
fs.mkdirSync(out, { recursive: true });

for (const p of samples) {
  if (!fs.existsSync(p)) continue;
  const raw = fs.readFileSync(p);
  const name = path.basename(p, path.extname(p));

  // OLD behavior: contain + dark letterbox
  const oldLetterbox = await sharp(raw)
    .resize(1600, 2560, {
      fit: "contain",
      background: { r: 20, g: 20, b: 24, alpha: 1 },
    })
    .jpeg({ quality: 90 })
    .toBuffer();
  fs.writeFileSync(path.join(out, `${name}__BEFORE-letterbox.jpg`), oldLetterbox);

  const prepared = await prepareKdpCovers(raw, { title: name, formats: "ebook" });
  fs.writeFileSync(path.join(out, `${name}__AFTER-fill.jpg`), prepared.ebookJpg);
  console.log(
    name,
    "matteTrimmed=",
    !!prepared.matteTrimmed,
    `→ ${prepared.ebookWidth}x${prepared.ebookHeight}`,
  );
}
console.log("Wrote demos to", out);
