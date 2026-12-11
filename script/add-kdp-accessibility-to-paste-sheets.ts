/**
 * Add an ACCESSIBILITY block (answer to KDP's "Are your images accessible?") to every KDP-PASTE-ALL.txt
 * under tmp/, based on a real scan of the book's EPUB (images + alt text quality).
 *
 *   node script/run-tsx.mjs script/add-kdp-accessibility-to-paste-sheets.ts
 *
 * KDP options:  All / Some / None / "I don't know" informative images include alt text.
 * Alt text counts as BAD when missing, empty, or just a file path / file name (useless to a screen reader).
 */
import fs from "fs";
import path from "path";
import JSZip from "jszip";

const TMP = path.join(process.cwd(), "tmp");
const PACKS = ["kdp-upload-now", "kdp-kids-upload-now", "kdp-fiction-ready", "kdp-pack"];

const ANSWER = {
  all: "All informative images include alternative text and/or extended description.",
  some: "Some informative images include alternative text and/or extended description.",
  none: "None of the informative images include alternative text and/or extended description.",
};

function badAlt(alt: string | null): boolean {
  if (alt === null) return true;
  const t = alt.trim();
  if (!t) return true;
  if (/^(\/|https?:|\.\.?\/)/i.test(t)) return true;
  if (/\.(png|jpe?g|gif|webp|svg)\s*$/i.test(t) && !/\s/.test(t)) return true;
  return false;
}

async function scanEpub(file: string) {
  const z = await JSZip.loadAsync(fs.readFileSync(file));
  let imgs = 0;
  let bad = 0;
  for (const name of Object.keys(z.files)) {
    if (!/\.x?html?$/i.test(name)) continue;
    const html = await z.file(name)!.async("string");
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      imgs++;
      const a = m[0].match(/\balt\s*=\s*"([^"]*)"/i);
      if (badAlt(a ? a[1] : null)) bad++;
    }
  }
  return { imgs, bad };
}

function findEpub(folder: string): string | null {
  const main = path.join(folder, "UPLOAD-1-MANUSCRIPT.epub");
  if (fs.existsSync(main)) return main;
  const dir = path.join(folder, "ebook");
  if (fs.existsSync(dir)) {
    const f = fs.readdirSync(dir).find((x) => x.endsWith(".epub"));
    if (f) return path.join(dir, f);
  }
  return null;
}

async function main() {
  const rows = ["pack,folder,images,images_needing_alt,answer"];
  let updated = 0;
  for (const pack of PACKS) {
    const root = path.join(TMP, pack);
    if (!fs.existsSync(root)) continue;
    for (const d of fs.readdirSync(root, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const folder = path.join(root, d.name);
      const paste = path.join(folder, "KDP-PASTE-ALL.txt");
      if (!fs.existsSync(paste)) continue;
      const epub = findEpub(folder);
      if (!epub) {
        console.log(`[skip] ${pack}/${d.name}: no epub`);
        continue;
      }
      const { imgs, bad } = await scanEpub(epub);
      let answer: string;
      let why: string;
      if (imgs === 0) {
        answer = ANSWER.all;
        why =
          "No images inside this book (text only; the cover is not counted), so no image is missing alt text. " +
          "If KDP's form shows a 'no images' option, pick that instead. This answer never blocks publishing " +
          "(KDP's default \"I don't know\" also publishes fine); it only shows on the Amazon detail page.";
      } else if (bad === 0) {
        answer = ANSWER.all;
        why = `All ${imgs} images have real descriptions.`;
      } else if (bad === imgs) {
        answer = ANSWER.none;
        why = `${imgs} images, none with a real description.`;
      } else {
        answer = ANSWER.some;
        why = `${imgs - bad} of ${imgs} images have real descriptions; ${bad} still need better alt text.`;
      }
      const block = [
        "--- ACCESSIBILITY (KDP > Kindle eBook Content > Accessibility Features > \"Are your images accessible?\") ---",
        `SELECT: ${answer}`,
        `Why: ${why}`,
        "--- END ACCESSIBILITY ---",
        "",
      ].join("\n");

      let text = fs.readFileSync(paste, "utf8");
      text = text.replace(/--- ACCESSIBILITY[\s\S]*?--- END ACCESSIBILITY ---\r?\n\r?\n?/, "");
      const at = text.indexOf("--- DESCRIPTION");
      text = at >= 0 ? text.slice(0, at) + block + "\n" + text.slice(at) : text + "\n" + block;
      fs.writeFileSync(paste, text, "utf8");
      updated++;
      rows.push([pack, d.name.replace(/,/g, ""), imgs, bad, answer.split(" ")[0]].join(","));
      console.log(`${pack}/${d.name.slice(0, 40).padEnd(40)} imgs=${imgs} bad=${bad} -> ${answer.split(" ")[0]}`);
    }
  }
  fs.writeFileSync(path.join(TMP, "KDP-ACCESSIBILITY-ANSWERS.csv"), rows.join("\n") + "\n", "utf8");
  console.log(`Updated ${updated} paste sheets`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
