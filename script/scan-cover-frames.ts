/**
 * Scan every draft cover for the Title Embed Sync dark-frame fingerprint and save
 * uploads/cover-title-frame-scan.json (used by the Cover Review "Title:" labels).
 * Usage: npx tsx --import ./script/load-env.ts script/scan-cover-frames.ts
 */
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { detectDarkFrame, readCoverFrameScan, writeCoverFrameScan } from "../server/coverFrameScan";

const rows = await db.select({ id: draftEbooks.id, coverUrl: draftEbooks.coverUrl }).from(draftEbooks);
const scan = readCoverFrameScan();
let scanned = 0;
let framed = 0;
let missing = 0;
for (const row of rows) {
  if (!row.coverUrl || scan[row.coverUrl]) continue;
  const name = row.coverUrl.split("?")[0].split("/").pop() || "";
  const file = path.join(process.cwd(), "uploads", "covers", name);
  if (!fs.existsSync(file)) {
    missing++;
    continue;
  }
  try {
    scan[row.coverUrl] = await detectDarkFrame(file);
    scanned++;
    if (scan[row.coverUrl].framed) framed++;
  } catch (err: any) {
    console.warn(`#${row.id} ${name}: ${err?.message || err}`);
  }
}
writeCoverFrameScan(scan);
console.log(`Scanned ${scanned} covers: ${framed} framed. Missing local files: ${missing}. Saved ${Object.keys(scan).length} results.`);
process.exit(0);
