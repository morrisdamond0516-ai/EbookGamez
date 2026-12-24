/** Pull live covers from ebookgamez.com into each kdp-pack book folder. */
import fs from "fs";
import path from "path";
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
    const b = KDP_PACK_BOOKS[i];
    const folder = `${String(i + 1).padStart(2, "0")}-${slugify(b.title)}`;
    const dir = path.join(outRoot, folder);
    try {
      const res = await fetch(`https://ebookgamez.com/api/books/${b.catalogId}`, {
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        console.log(`#${b.catalogId} API ${res.status}`);
        fail++;
        continue;
      }
      const book = await res.json();
      const coverUrl: string | null = book.coverUrl || null;
      if (!coverUrl) {
        console.log(`#${b.catalogId} no coverUrl`);
        fail++;
        continue;
      }
      const abs = coverUrl.startsWith("http") ? coverUrl : `https://ebookgamez.com${coverUrl}`;
      const img = await fetch(abs, { signal: AbortSignal.timeout(60_000) });
      if (!img.ok) {
        console.log(`#${b.catalogId} cover fetch ${img.status} ${abs}`);
        fail++;
        continue;
      }
      const buf = Buffer.from(await img.arrayBuffer());
      const ext = abs.toLowerCase().includes(".png") ? ".png" : ".jpg";
      const name = `cover-front${ext}`;
      fs.mkdirSync(path.join(dir, "ebook"), { recursive: true });
      fs.mkdirSync(path.join(dir, "paperback"), { recursive: true });
      fs.writeFileSync(path.join(dir, "ebook", name), buf);
      fs.writeFileSync(path.join(dir, "paperback", name), buf);
      fs.writeFileSync(
        path.join(dir, "COVER-NOTE.txt"),
        `Live title: ${book.title}\nCover source: ${abs}\nBytes: ${buf.length}\nUse this FRONT image for ebook cover upload.\nFor paperback, use KDP Cover Creator with this front image OR build a wrap PDF.\n`,
        "utf8",
      );
      console.log(`#${b.catalogId} OK ${buf.length}b → ${folder}/${name}`);
      ok++;
    } catch (e: any) {
      console.log(`#${b.catalogId} ERR ${e?.message || e}`);
      fail++;
    }
  }
  console.log(`\nCovers: ${ok} ok, ${fail} fail`);
}

main();
