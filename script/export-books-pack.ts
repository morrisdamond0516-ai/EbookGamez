/**
 * Write library export ZIP locally (JSON + cover images).
 *
 *   npx tsx --import ./script/load-env.ts script/export-books-pack.ts
 *   npx tsx --import ./script/load-env.ts script/export-books-pack.ts --out ./ebookgamez-books-export.zip
 */
import "./load-env.ts";
import path from "path";
import { writeBooksExportZip } from "../server/bookExportPack.ts";

const outArg = process.argv.find((a) => a.startsWith("--out="));
const outPath =
  outArg?.slice("--out=".length) ||
  path.join(process.cwd(), `ebookgamez-books-${new Date().toISOString().slice(0, 10)}.zip`);

console.log(`Writing export to ${outPath} ...`);
const payload = await writeBooksExportZip(outPath);
console.log("Done.", {
  books: payload.totalBooks,
  drafts: payload.totalDrafts,
  coversInZip: payload.uniqueCoverFiles,
  coversMissing: payload.coversMissing,
});

process.exit(0);
