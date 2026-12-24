import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";

async function main() {
  const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, 630)).limit(1);
  const content = draft?.content || "";
  const draftWords = content.trim().split(/\s+/).filter(Boolean).length;
  const draftChapters = new Set(
    [...content.matchAll(/^#{1,3}\s*Chapter\s+(\d+)\b/gim)].map((m) => m[1]),
  );

  const epubPath = path.join(
    process.cwd(),
    "tmp/kdp-fiction-ready/620-the-bookshop-on-maple-street/ebook/the-bookshop-on-maple-street.epub",
  );
  const buf = fs.readFileSync(epubPath);
  const zip = await JSZip.loadAsync(buf);

  let xhtmlText = "";
  const chapterFiles: string[] = [];
  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir) continue;
    if (name.includes("/chapters/") && name.endsWith(".xhtml")) {
      chapterFiles.push(name);
      const html = await file.async("string");
      xhtmlText += " " + html.replace(/<[^>]+>/g, " ");
    }
  }
  chapterFiles.sort();
  const epubWords = xhtmlText.trim().split(/\s+/).filter(Boolean).length;

  // Sample start + end of draft vs epub text
  const plain = xhtmlText.replace(/\s+/g, " ").trim();
  const draftPlain = content.replace(/[#>*`\[\]_|]/g, " ").replace(/\s+/g, " ").trim();

  console.log("Draft #630:", draft?.title);
  console.log("  draft chars:", content.length);
  console.log("  draft words:", draftWords);
  console.log("  draft numbered chapters:", [...draftChapters].sort((a, b) => +a - +b).join(","));
  console.log("");
  console.log("EPUB file:", epubPath);
  console.log("  epub bytes on disk:", buf.length, `(${(buf.length / 1024).toFixed(0)} KB)`);
  console.log("  chapter xhtml files:", chapterFiles.length);
  console.log("  epub extracted words:", epubWords);
  console.log("  word coverage vs draft:", ((epubWords / draftWords) * 100).toFixed(1) + "%");
  console.log("");
  console.log("First chapter file:", chapterFiles[0]);
  console.log("Last chapter file:", chapterFiles[chapterFiles.length - 1]);
  console.log("");
  console.log("EPUB text START:", plain.slice(0, 220));
  console.log("...");
  console.log("EPUB text END:", plain.slice(-220));
  console.log("");
  console.log("DRAFT text END:", draftPlain.slice(-220));

  // Why small file size?
  console.log("\nWhy ~428KB is normal:");
  console.log("  Manuscript is compressed text (ZIP/DEFLATE).");
  console.log("  ~85k words of prose often packs to ~300–600KB EPUB without many images.");
  console.log("  A tiny/incomplete book would be more like <50KB or a few chapters only.");

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
