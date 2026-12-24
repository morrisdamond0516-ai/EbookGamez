import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  countResolvedIllustrationMarkers,
  countUnprocessedIllustrationMarkers,
} from "@shared/activityBookContent";

const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, 707));
if (!d) {
  console.log("Draft 707 not found");
  process.exit(1);
}
const c = d.content || "";
const words = c.split(/\s+/).filter(Boolean).length;
console.log("=== DB draft #707 ===");
console.log({
  title: d.title,
  status: d.status,
  genre: d.genre,
  words,
  contentChars: c.length,
  resolvedIllus: countResolvedIllustrationMarkers(c),
  pendingIllus: countUnprocessedIllustrationMarkers(c),
});

const epubPath = path.join(
  process.cwd(),
  "tmp/kdp-upload-now/32-the-ember-bond/UPLOAD-1-MANUSCRIPT.epub",
);
const buf = fs.readFileSync(epubPath);
console.log("\n=== Pack EPUB ===");
console.log({ bytes: buf.length, KB: Math.round(buf.length / 1024) });

const zip = await JSZip.loadAsync(buf);
const names = Object.keys(zip.files).sort();
let chapterWords = 0;
let imageBytes = 0;
let imageCount = 0;
const chapters: string[] = [];
for (const name of names) {
  const f = zip.files[name];
  if (f.dir) continue;
  if (name.includes("/chapters/") && name.endsWith(".xhtml")) {
    chapters.push(name);
    const html = await f.async("string");
    chapterWords += html.replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length;
  }
  if (name.includes("/images/")) {
    imageCount++;
    const b = await f.async("nodebuffer");
    imageBytes += b.length;
  }
}
console.log({
  files: names.length,
  chapters: chapters.length,
  chapterWordsApprox: chapterWords,
  images: imageCount,
  imageKB: Math.round(imageBytes / 1024),
  hasCoverXhtml: names.includes("OEBPS/cover.xhtml"),
  sampleFiles: names.filter((n) => /cover|ch001|content\.opf/i.test(n)),
});

// Compare a few other adult EPUBs
console.log("\n=== Other adult EPUB sizes (sample) ===");
const root = path.join(process.cwd(), "tmp/kdp-upload-now");
for (const dir of fs.readdirSync(root).filter((x) => /^\d{2}-/.test(x)).slice(0, 8)) {
  const ep = path.join(root, dir, "UPLOAD-1-MANUSCRIPT.epub");
  if (!fs.existsSync(ep)) continue;
  const kb = Math.round(fs.statSync(ep).size / 1024);
  console.log(`${dir}: ${kb}KB`);
}
