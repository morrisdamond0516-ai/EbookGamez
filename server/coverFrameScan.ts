import fs from "fs";
import path from "path";
import sharp from "sharp";

/**
 * Title Embed Sync's framed prompts (Replit Embed #1–#2 and June 26 Embed #3) asked for
 * "a framed ebook cover displayed on a dark background… INSET with a visible dark border on ALL four sides".
 * A flat dark band on the left and right that ends in a sharp, straight edge is that prompt's fingerprint;
 * cover-style art is full-bleed (dark vignettes fade instead of stepping).
 */
export type CoverFrameResult = { framed: boolean; leftPct: number; rightPct: number; leftStep: number; rightStep: number };
export type CoverFrameScan = Record<string, CoverFrameResult>;

const SCAN_FILE = path.join(process.cwd(), "uploads", "cover-title-frame-scan.json");
const GRID = 256;

export async function detectDarkFrame(file: string | Buffer): Promise<CoverFrameResult> {
  const { data } = await sharp(file).resize(GRID, GRID, { fit: "fill" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const y0 = Math.round(GRID * 0.2);
  const y1 = Math.round(GRID * 0.8);
  const column = (x: number) => {
    const values: number[] = [];
    for (let y = y0; y < y1; y++) values.push(data[y * GRID + x]);
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    return { mean, sd };
  };
  const side = (dir: 1 | -1) => {
    const limit = Math.round(GRID * 0.3);
    const cols = Array.from({ length: limit }, (_, i) => column(dir === 1 ? i : GRID - 1 - i));
    let width = 0;
    while (width < limit && cols[width].mean < 60 && cols[width].sd <= 4) width++;
    let step = 0;
    let groove = false;
    for (let i = 3; i + 3 < limit; i++) {
      step = Math.max(step, Math.round(cols[i + 3].mean - cols[i].mean));
      const m = cols[i].mean;
      if (m <= 12 && cols[i - 3].mean >= m + 8 && cols[i + 3].mean >= m + 8) groove = true;
    }
    return { pct: +((width / GRID) * 100).toFixed(1), step, edge: step >= 20 || groove };
  };
  const row = (y: number) => {
    const values: number[] = [];
    for (let x = Math.round(GRID * 0.2); x < Math.round(GRID * 0.8); x++) values.push(data[y * GRID + x]);
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    return { mean, sd };
  };
  const flatRows = (dir: 1 | -1) => {
    let height = 0;
    while (height < GRID * 0.3) {
      const r = row(dir === 1 ? height : GRID - 1 - height);
      if (r.mean < 60 && r.sd <= 4) height++;
      else break;
    }
    return (height / GRID) * 100;
  };
  const left = side(1);
  const right = side(-1);
  const sharpSides = left.pct >= 3 && right.pct >= 3 && left.edge && right.edge;
  const flatAllSides = left.pct >= 3 && right.pct >= 3 && flatRows(1) >= 2 && flatRows(-1) >= 2;
  const framed = sharpSides || flatAllSides;
  return { framed, leftPct: left.pct, rightPct: right.pct, leftStep: left.step, rightStep: right.step };
}

export function readCoverFrameScan(): CoverFrameScan {
  try {
    return JSON.parse(fs.readFileSync(SCAN_FILE, "utf8"));
  } catch {
    return {};
  }
}

export function writeCoverFrameScan(scan: CoverFrameScan): void {
  fs.mkdirSync(path.dirname(SCAN_FILE), { recursive: true });
  fs.writeFileSync(SCAN_FILE, JSON.stringify(scan, null, 2));
}
