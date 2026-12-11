/**
 * Re-export all KDP_UPLOAD_NOW manuscripts with KDP-safe EPUB rules:
 * - Marketing cover = separate JPG (already in ebook/cover-front-kdp.jpg)
 * - Manuscript EPUB = NO HTML cover.xhtml page; internal cover IMAGE only in OPF
 *
 *   npx tsx --import ./script/load-env.ts script/reexport-kdp-epubs-safe.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { generateDistributionEpub, validateEpubOpf } from "../server/epubGenerator.ts";
import { KDP_UPLOAD_NOW } from "../shared/kdpQueues.ts";

const outRoot = path.join(process.cwd(), "tmp", "kdp-upload-now");

function findFolder(index: number): string | null {
  const prefix = String(index).padStart(2, "0") + "-";
  const dirs = fs
    .readdirSync(outRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith(prefix));
  return dirs[0] ? path.join(outRoot, dirs[0].name) : null;
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 52);
}

async function validateEpub(buf: Buffer): Promise<string[]> {
  const issues: string[] = [];
  const zip = await JSZip.loadAsync(buf);
  if (zip.file("OEBPS/cover.xhtml")) {
    issues.push("cover.xhtml still present — must remove HTML cover page");
  }
  const opf = await zip.file("OEBPS/content.opf")?.async("string");
  if (!opf) return ["missing content.opf"];
  issues.push(...validateEpubOpf(opf));
  if (!zip.file("OEBPS/images/cover.jpg")) {
    issues.push("missing internal cover.jpg image");
  }
  // Spine must not reference cover-page
  if (/idref="cover-page"/.test(opf)) issues.push("spine still references cover-page");
  return issues;
}

async function main() {
  if (!fs.existsSync(outRoot)) {
    console.error("Missing tmp/kdp-upload-now — run export-kdp-upload-now.ts first");
    process.exit(1);
  }

  const guide = [
    "KDP UPLOAD RULES (researched from Amazon help G6GTK3T3NUHKLEFX)",
    "===============================================================",
    "",
    "1) MARKETING COVER (store page) — upload SEPARATELY",
    "   File: ebook/cover-front-kdp.jpg",
    "   This is the Amazon detail-page cover. FRONT ONLY. Not in the manuscript upload slot.",
    "",
    "2) MANUSCRIPT (Kindle ebook file) — upload SEPARATELY",
    "   File: ebook/*.epub",
    "   Contains story chapters + an INTERNAL cover IMAGE declared in OPF.",
    "   Does NOT include an HTML cover page (cover.xhtml) — Amazon says that doubles",
    "   the cover or fails conversion.",
    "",
    "3) PAPERBACK — different files again",
    "   Interior: paperback/interior.pdf (no wrap cover inside)",
    "   Cover wrap: paperback/cover-wrap-print-ready.pdf  OR Cover Creator + front JPG",
    "",
    "Author field: EbookGamez (never put website URLs in author/contributor).",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outRoot, "KDP-FILE-SEPARATION-RULES.txt"), guide, "utf8");

  let ok = 0;
  let fail = 0;
  for (let i = 1; i <= KDP_UPLOAD_NOW.length; i++) {
    const item = KDP_UPLOAD_NOW[i - 1];
    const folder = findFolder(i);
    if (!folder) {
      console.log(`[${i}] missing folder`);
      fail++;
      continue;
    }
    const ebookDir = path.join(folder, "ebook");
    fs.mkdirSync(ebookDir, { recursive: true });

    console.log(`[${i}/${KDP_UPLOAD_NOW.length}] draft ${item.draftId} ${item.title.slice(0, 48)}`);
    try {
      const epubBuf = await generateDistributionEpub(item.draftId);
      const issues = await validateEpub(epubBuf);
      // remove old epubs
      for (const f of fs.readdirSync(ebookDir).filter((x) => x.endsWith(".epub"))) {
        fs.unlinkSync(path.join(ebookDir, f));
      }
      const name = `${slugify(item.title)}.epub`;
      fs.writeFileSync(path.join(ebookDir, name), epubBuf);

      const readme = [
        "UPLOAD TO KDP — TWO SEPARATE FILES",
        "=================================",
        "Manuscript slot:  ebook/" + name,
        "Cover slot:       ebook/cover-front-kdp.jpg",
        "",
        "Do NOT skip the separate cover upload even though the EPUB has an internal cover image.",
        "Do NOT paste website URLs into the Author field.",
        "",
        issues.length ? "VALIDATION:\n" + issues.map((x) => "- " + x).join("\n") : "VALIDATION: OK (no HTML cover page; cover-image present)",
        "",
      ].join("\n");
      fs.writeFileSync(path.join(folder, "README.txt"), readme, "utf8");

      if (issues.length) {
        console.log("  WARN", issues.join("; "));
        fail++;
      } else {
        console.log(`  OK ${(epubBuf.length / 1024).toFixed(0)}KB ${name}`);
        ok++;
      }
    } catch (e: any) {
      console.log("  FAIL", e?.message || e);
      fail++;
    }
  }

  fs.writeFileSync(
    path.join(outRoot, "EPUB-REEXPORT-REPORT.txt"),
    `Re-exported ${KDP_UPLOAD_NOW.length} EPUBs for KDP-safe cover separation.\nOK=${ok} issues=${fail}\nSee KDP-FILE-SEPARATION-RULES.txt\n`,
    "utf8",
  );
  console.log(`\nDone OK=${ok} issues=${fail}`);
  process.exit(issuesExit(ok, fail));
}

function issuesExit(ok: number, fail: number) {
  return fail && !ok ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
