/**
 * Add ebook + paperback + hardcover list prices to every KDP-PASTE-ALL.txt in tmp/kdp-upload-now,
 * and write tmp/kdp-upload-now/KDP-PRICES.csv.
 *
 *   node script/run-tsx.mjs script/add-kdp-prices-to-paste-sheets.ts
 *
 * Print prices use KDP's own formulas (Amazon.com, 6x9 black ink, regular trim):
 *   paperback  cost = 1.00 + 0.012 x pages (110-828 pp)      hardcover  cost = 5.65 + 0.012 x pages (110-550 pp)
 *   royalty 60% at list >= $9.99, 50% at <= $9.98;  minimum list = cost / rate
 * KDP page count is NOT the same as our interior.pdf count. Exact width from
 * KDP-EXACT-COVER-SIZES.csv wins; otherwise estimate x1.10 safety so the price stays above the minimum.
 */
import fs from "fs";
import path from "path";
import { PDFDocument } from "pdf-lib";
import { eq } from "drizzle-orm";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { KDP_KIDS_UPLOAD_NOW } from "../shared/kdpQueues.ts";

// `--pack=kids` prices tmp/kdp-kids-upload-now (ebook $3.99 per KDP_KIDS_UPLOAD_NOW.suggestPriceEbook).
const KIDS = process.argv.includes("--pack=kids");
const ROOT = path.join(process.cwd(), "tmp", KIDS ? "kdp-kids-upload-now" : "kdp-upload-now");
const EBOOK_PRICE = KIDS ? 3.99 : 4.99;
const KDP_PAGE_SCALE = 490.67 / 240;
const SPINE_PER_PAGE = 0.002252;
const PAPER_ROYALTY_TARGET = 2.5; // $/copy we want after printing
const HARD_ROYALTY_TARGET = 4.0;
const PAPER_FLOOR = 11.99;
const HARD_FLOOR = 21.99;

const money = (n: number) => "$" + n.toFixed(2);
/** Round UP to the next x.99 that is >= p */
function ninetyNine(p: number): number {
  const v = Math.ceil(p) - 0.01;
  return v >= p - 1e-9 ? Number(v.toFixed(2)) : Number((v + 1).toFixed(2));
}
function minList(cost: number): number {
  const at60 = cost / 0.6;
  if (at60 >= 9.99) return Math.ceil(at60 * 100) / 100;
  return Math.ceil((cost / 0.5) * 100) / 100;
}
function royalty(price: number, cost: number): number {
  return (price >= 9.99 ? 0.6 : 0.5) * price - cost;
}
function suggest(cost: number, target: number, floor: number): number {
  const wanted = (cost + target) / 0.6;
  const p = ninetyNine(Math.max(floor, wanted, minList(cost)));
  return Math.min(p, 49.99);
}

async function main() {
  const exact = new Map<number, number>();
  const csv = path.join(ROOT, "KDP-EXACT-COVER-SIZES.csv");
  if (fs.existsSync(csv)) {
    for (const line of fs.readFileSync(csv, "utf8").split(/\r?\n/).slice(1)) {
      const c = line.split(",");
      const w = parseFloat(c[c.length - 1]);
      if (Number(c[0]) && w > 12.3 && w < 20) exact.set(Number(c[0]), w);
    }
  }
  const dirs = fs.readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const rows: string[] = ["index,book,pages_basis,pages_used,ebook,paperback,paperback_min,paperback_royalty,hardcover,hardcover_min,hardcover_royalty,notes"];

  for (let i = 0; i < dirs.length; i++) {
    const n = i + 1;
    const folder = path.join(ROOT, dirs[i]);
    const pasteFile = path.join(folder, "KDP-PASTE-ALL.txt");
    if (!fs.existsSync(pasteFile)) continue;
    const interior = path.join(folder, "paperback", "interior.pdf");
    const hasInterior = fs.existsSync(interior);
    const localPages = hasInterior
      ? (await PDFDocument.load(fs.readFileSync(interior), { ignoreEncryption: true })).getPageCount()
      : 240;

    let pages: number;
    let basis: string;
    const w = exact.get(n);
    if (w) {
      pages = Math.round((w - 12.25) / SPINE_PER_PAGE);
      basis = `KDP exact (cover ${w}" wide)`;
    } else if (!hasInterior) {
      // No interior.pdf yet: ~156 words per KDP page (measured), +10% safety.
      const [draft] = await db
        .select()
        .from(draftEbooks)
        .where(eq(draftEbooks.id, KDP_KIDS_UPLOAD_NOW[i].draftId))
        .limit(1);
      const words = (draft?.content || "").trim().split(/\s+/).filter(Boolean).length;
      pages = Math.round((words / (KIDS ? 126 : 156)) * 1.1);
      basis = `estimate from ${words} words (+10% safety) — no interior.pdf yet; KDP page count shows after you upload the interior`;
    } else {
      pages = Math.round(localPages * KDP_PAGE_SCALE * 1.1); // estimate + 10% safety
      basis = "estimate (+10% safety) — KDP page count shows after you upload the interior";
    }

    const notes: string[] = [];
    const paperCost = 1.0 + 0.012 * pages;
    const paperMin = minList(paperCost);
    const paperPrice = suggest(paperCost, PAPER_ROYALTY_TARGET, PAPER_FLOOR);
    const paperRoy = royalty(paperPrice, paperCost);

    let hardLine: string;
    let hardPrice = 0;
    let hardMin = 0;
    let hardRoy = 0;
    if (pages > 550 && w) {
      hardLine = `HARDCOVER: NOT AVAILABLE — KDP hardcover max is 550 pages (this book = ${pages}). Skip hardcover or shorten interior.`;
      notes.push("hardcover over 550 pages");
    } else {
      // estimate only: price at the 550-page ceiling and flag; real KDP count decides availability
      const hardPages = Math.min(pages, 550);
      if (pages > 550) notes.push("hardcover only if KDP counts <=550 pages");
      const hardCost = 5.65 + 0.012 * hardPages;
      hardMin = minList(hardCost);
      hardPrice = suggest(hardCost, HARD_ROYALTY_TARGET, HARD_FLOOR);
      hardRoy = royalty(hardPrice, hardCost);
      hardLine = `HARDCOVER list price:  ${money(hardPrice)}   (printing ${money(hardCost)}; KDP minimum ${money(hardMin)}; you earn ≈ ${money(hardRoy)}/copy at 60%)${pages > 550 ? "\n  NOTE: hardcover max is 550 pages; if KDP counts more, skip hardcover for this book." : ""}`;
    }

    const block = [
      "--- PRICING (KDP > Rights & Pricing > Primary marketplace: Amazon.com; leave other stores on auto-convert) ---",
      `EBOOK list price:      ${money(EBOOK_PRICE)}   (70% royalty range is $2.99-$9.99)`,
      `PAPERBACK list price:  ${money(paperPrice)}   (6x9 black ink; printing ${money(paperCost)}; KDP minimum ${money(paperMin)}; you earn ≈ ${money(paperRoy)}/copy at ${paperPrice >= 9.99 ? "60" : "50"}%)`,
      hardLine,
      `Page basis: ~${pages} pages — ${basis}.`,
      "If KDP shows a higher minimum than the price above, use KDP's minimum rounded up to x.99.",
      "--- END PRICING ---",
      "",
    ].join("\n");

    let text = fs.readFileSync(pasteFile, "utf8");
    text = text.replace(/--- PRICING[\s\S]*?--- END PRICING ---\r?\n\r?\n?/, "");
    if (/^Price: .*$/m.test(text)) text = text.replace(/^Price: .*$/m, `Price: ${money(EBOOK_PRICE)} (ebook — paperback/hardcover prices in PRICING section below)`);
    const marker = "--- DESCRIPTION";
    const at = text.indexOf(marker);
    text = at >= 0 ? text.slice(0, at) + block + "\n" + text.slice(at) : text + "\n" + block;
    fs.writeFileSync(pasteFile, text, "utf8");

    rows.push(
      [
        n,
        dirs[i].replace(/^\d+-/, "").replace(/,/g, ""),
        basis.startsWith("KDP exact") ? "exact" : "estimate",
        pages,
        EBOOK_PRICE.toFixed(2),
        paperPrice.toFixed(2),
        paperMin.toFixed(2),
        paperRoy.toFixed(2),
        hardPrice ? hardPrice.toFixed(2) : "n/a",
        hardMin ? hardMin.toFixed(2) : "n/a",
        hardPrice ? hardRoy.toFixed(2) : "n/a",
        notes.join("; "),
      ].join(","),
    );
    console.log(`[${n}] ${dirs[i].slice(0, 36).padEnd(36)} pp~${pages} ebook ${money(EBOOK_PRICE)} paper ${money(paperPrice)} hard ${hardPrice ? money(hardPrice) : "n/a"}`);
  }
  fs.writeFileSync(path.join(ROOT, "KDP-PRICES.csv"), rows.join("\n") + "\n", "utf8");
  console.log("wrote KDP-PRICES.csv");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
