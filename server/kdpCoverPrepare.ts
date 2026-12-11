/**
 * Resize / pad covers to KDP-safe dimensions using sharp.
 *
 * Policy: the ART fills the ebook cover rectangle.
 * - Trim thick dark matte/frames baked into AI art
 * - Use cover-fit (crop) instead of letterbox bars so attention stays on the image
 */
import sharp from "sharp";
import {
  KDP_EBOOK_COVER,
  KDP_PAPERBACK_FRONT_300DPI,
  analyzeEbookCoverDimensions,
  suggestPaperbackTrim,
  type CoverDimensionReport,
  type PaperbackTrim,
} from "../shared/kdpCoverDimensions.ts";

export type PreparedKdpCovers = {
  source: CoverDimensionReport;
  ebookJpg: Buffer;
  ebookWidth: number;
  ebookHeight: number;
  paperbackJpg: Buffer;
  paperbackWidth: number;
  paperbackHeight: number;
  trim: PaperbackTrim;
  reportText: string;
  /** Pixels trimmed from each edge before fit (if any) */
  matteTrimmed?: { left: number; top: number; right: number; bottom: number };
};

/**
 * Detect and crop a near-uniform dark matte / museum picture-frame around cover art.
 * Handles both sharp.trim() flat mattes and thicker recessed black frames from AI styles.
 */
export async function trimCoverMatte(input: Buffer): Promise<{
  buffer: Buffer;
  trimmed: boolean;
  before: { width: number; height: number };
  after: { width: number; height: number };
  crop?: { left: number; top: number; width: number; height: number };
}> {
  const beforeMeta = await sharp(input).metadata();
  const before = { width: beforeMeta.width || 0, height: beforeMeta.height || 0 };
  if (before.width < 64 || before.height < 64) {
    return { buffer: input, trimmed: false, before, after: before };
  }

  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;
  const lumAt = (x: number, y: number) => {
    const i = (y * w + x) * ch;
    return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  };

  /** How many pixels deep a dark band runs from an edge (museum frame / matte). */
  const darkBandDepth = (dir: "top" | "bottom" | "left" | "right", darkMax = 48) => {
    const max = dir === "top" || dir === "bottom" ? Math.floor(h * 0.28) : Math.floor(w * 0.28);
    const samples = 9;
    let depth = 0;
    for (let d = 0; d < max; d++) {
      let dark = 0;
      for (let s = 0; s < samples; s++) {
        const t = (s + 1) / (samples + 1);
        let L = 0;
        if (dir === "top") L = lumAt(Math.floor(w * t), d);
        else if (dir === "bottom") L = lumAt(Math.floor(w * t), h - 1 - d);
        else if (dir === "left") L = lumAt(d, Math.floor(h * t));
        else L = lumAt(w - 1 - d, Math.floor(h * t));
        if (L < darkMax) dark++;
      }
      // allow a little noise in the frame
      if (dark >= samples - 2) depth = d + 1;
      else break;
    }
    return depth;
  };

  const bands = {
    top: darkBandDepth("top"),
    bottom: darkBandDepth("bottom"),
    left: darkBandDepth("left"),
    right: darkBandDepth("right"),
  };

  // Picture-frame pattern: dark band on most sides, and at least one side meaningfully thick
  const sided =
    (bands.top > 4 ? 1 : 0) +
    (bands.bottom > 4 ? 1 : 0) +
    (bands.left > 4 ? 1 : 0) +
    (bands.right > 4 ? 1 : 0);
  const maxBand = Math.max(bands.top, bands.bottom, bands.left, bands.right);
  const minUseful = Math.max(6, Math.round(Math.min(w, h) * 0.015));

  if (sided >= 3 && maxBand >= minUseful) {
    // Crop just inside the frame; leave a 2px safety so we don't clip art bevels
    const pad = 2;
    const left = Math.max(0, bands.left - pad);
    const top = Math.max(0, bands.top - pad);
    const right = Math.max(0, bands.right - pad);
    const bottom = Math.max(0, bands.bottom - pad);
    const cropW = w - left - right;
    const cropH = h - top - bottom;
    if (cropW > w * 0.55 && cropH > h * 0.55 && (left + right + top + bottom) > 0) {
      const cropped = await sharp(input)
        .extract({ left, top, width: cropW, height: cropH })
        .toBuffer();
      return {
        buffer: cropped,
        trimmed: true,
        before,
        after: { width: cropW, height: cropH },
        crop: { left, top, width: cropW, height: cropH },
      };
    }
  }

  // Fallback: sharp.trim for flat solid mattes
  try {
    const edgeAvg = (() => {
      let sum = 0;
      let n = 0;
      const step = Math.max(1, Math.floor(Math.min(w, h) / 40));
      for (let x = 0; x < w; x += step) {
        sum += lumAt(x, 0) + lumAt(x, h - 1);
        n += 2;
      }
      for (let y = 0; y < h; y += step) {
        sum += lumAt(0, y) + lumAt(w - 1, y);
        n += 2;
      }
      return sum / Math.max(1, n);
    })();
    if (edgeAvg <= 50) {
      const trimmedBuf = await sharp(input)
        .trim({
          background: { r: 8, g: 8, b: 10, alpha: 1 },
          threshold: 32,
        })
        .toBuffer();
      const afterMeta = await sharp(trimmedBuf).metadata();
      const after = { width: afterMeta.width || 0, height: afterMeta.height || 0 };
      const areaBefore = before.width * before.height;
      const areaAfter = after.width * after.height;
      if (areaAfter < areaBefore * 0.98 && areaAfter > areaBefore * 0.45) {
        return {
          buffer: trimmedBuf,
          trimmed: true,
          before,
          after,
          crop: {
            left: Math.round((before.width - after.width) / 2),
            top: Math.round((before.height - after.height) / 2),
            width: after.width,
            height: after.height,
          },
        };
      }
    }
  } catch {
    // keep original
  }
  return { buffer: input, trimmed: false, before, after: before };
}

/**
 * Fill exact size with the artwork (crop overflow). No letterbox bars.
 * Attention stays on the image — empty dark borders are not added.
 */
async function fitCoverFill(input: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(input)
    .rotate() // honor EXIF
    .resize(width, height, {
      fit: "cover",
      // Center crop — keeps baked-in title lettering; attention-crop often clipped edge titles
      position: "centre",
      withoutEnlargement: false,
    })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

export async function prepareKdpCovers(
  sourceBuf: Buffer,
  opts: { title: string; formats: string; trim?: PaperbackTrim },
): Promise<PreparedKdpCovers> {
  const matte = await trimCoverMatte(sourceBuf);
  const workBuf = matte.buffer;

  const meta = await sharp(workBuf).metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  const source = analyzeEbookCoverDimensions(width, height, workBuf.length);

  const trim = opts.trim || suggestPaperbackTrim(opts.formats, opts.title);
  const paper = KDP_PAPERBACK_FRONT_300DPI[trim];

  const ebookJpg = await fitCoverFill(
    workBuf,
    KDP_EBOOK_COVER.idealWidth,
    KDP_EBOOK_COVER.idealHeight,
  );
  const paperbackJpg = await fitCoverFill(workBuf, paper.width, paper.height);

  const ebookMeta = await sharp(ebookJpg).metadata();
  const paperMeta = await sharp(paperbackJpg).metadata();

  const reportText = [
    "COVER DIMENSION REPORT (auto-prepared for KDP)",
    "==============================================",
    "",
    `Source: ${matte.before.width}×${matte.before.height} (${sourceBuf.length} bytes)`,
    matte.trimmed
      ? `Matte/frame trimmed → ${matte.after.width}×${matte.after.height} (dark border removed so art fills the cover)`
      : "Matte/frame trim: none needed",
    `Source ebook-ready: ${source.ebookOk ? "YES" : "NO — resized below"}`,
    `Source ideal: ${source.ebookIdeal ? "YES" : "NO"}`,
    ...(source.blockers.length ? source.blockers.map((b) => `  BLOCKER: ${b}`) : []),
    ...(source.warnings.length ? source.warnings.map((w) => `  WARN: ${w}`) : []),
    "",
    `Ebook upload file: cover-front-kdp.jpg`,
    `  Size: ${ebookMeta.width}×${ebookMeta.height} (KDP ideal ${KDP_EBOOK_COVER.idealWidth}×${KDP_EBOOK_COVER.idealHeight})`,
    `  Fit: COVER (fill) — no letterbox bars; slight crop if aspect differs`,
    `  Bytes: ${ebookJpg.length}`,
    `  Upload this as the Kindle marketing cover (FRONT ONLY).`,
    "",
    `Paperback front file: cover-front-300dpi.jpg`,
    `  Trim: ${paper.label}`,
    `  Size: ${paperMeta.width}×${paperMeta.height} @ 300 DPI front panel`,
    `  Bytes: ${paperbackJpg.length}`,
    `  Use with KDP Cover Creator, OR build a full wrap PDF (back+spine+front+0.125" bleed).`,
    `  Do NOT upload this alone as a paperback wrap — it is FRONT ONLY.`,
    "",
    "Original also saved as cover-front-original.* for reference.",
    "",
  ].join("\n");

  return {
    source,
    ebookJpg,
    ebookWidth: ebookMeta.width || KDP_EBOOK_COVER.idealWidth,
    ebookHeight: ebookMeta.height || KDP_EBOOK_COVER.idealHeight,
    paperbackJpg,
    paperbackWidth: paperMeta.width || paper.width,
    paperbackHeight: paperMeta.height || paper.height,
    trim,
    reportText,
    matteTrimmed: matte.trimmed
      ? {
          left: matte.crop?.left || 0,
          top: matte.crop?.top || 0,
          right: Math.max(0, matte.before.width - matte.after.width - (matte.crop?.left || 0)),
          bottom: Math.max(0, matte.before.height - matte.after.height - (matte.crop?.top || 0)),
        }
      : undefined,
  };
}
