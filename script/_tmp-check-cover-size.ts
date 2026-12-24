import fs from "fs";
import { PDFDocument } from "pdf-lib";

async function main() {
  const p =
    "tmp/kdp-upload-now/01-the-bookshop-on-maple-street-a-small-town-romance/paperback/cover-wrap-print-ready.pdf";
  const d = await PDFDocument.load(fs.readFileSync(p));
  const page = d.getPages()[0];
  const { width, height } = page.getSize();
  console.log("inches:", (width / 72).toFixed(3), "x", (height / 72).toFixed(3));
  console.log("file time/size:", fs.statSync(p).mtime.toISOString(), fs.statSync(p).size);
}
main();
