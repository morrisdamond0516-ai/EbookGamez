/**
 * Resize / polish covers for KDP + wide storefronts (D2D / Apple / Kobo / Google).
 *
 * Policy (validated on upload lists): stretch + polish from the original — NO crop.
 * - KDP ebook / Kindle: exactly 1600×2560
 * - D2D / wide storefronts: exactly 1600×2400
 * - Paperback front @ 300 DPI: trim panel size (6×9 → 1800×2700)
 * - Mild sharpen + contrast for thumbnails; sRGB JPEG 4:2:0
 *
 * Do not letterbox, cover-crop, or side-inset. Fit is always stretch-to-size (fit=fill).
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
  fitMode: CoverFitMode;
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
 * Second-pass trim for AI covers that bake a cinematic letterbox into the art
 * (solid black bands inside an otherwise non-frame square). Removes remaining
 * near-black rows/columns so fill-crop doesn't leave black bars on KDP.
 */
export async function trimInternalLetterbox(input: Buffer): Promise<{
  buffer: Buffer;
  trimmed: boolean;
  before: { width: number; height: number };
  after: { width: number; height: number };
}> {
  const meta = await sharp(input).metadata();
  const before = { width: meta.width || 0, height: meta.height || 0 };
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
  // Portrait sources: only strip thin true-black rails (baked frames). Deep
  // dark ceilings/sky are scene — over-trimming them caused postage stamps.
  const alreadyPortrait = h / Math.max(1, w) >= 1.25;
  const rowAvg = (y: number) => {
    let s = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * ch;
      s += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    return s / w;
  };
  const colAvg = (x: number) => {
    let s = 0;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * ch;
      s += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    return s / h;
  };
  /**
   * Find where real content starts: first index where `span` consecutive
   * samples stay above the dark threshold (skips thin bright hairlines
   * sitting above a cinematic letterbox band).
   */
  const findContentStart = (
    max: number,
    sample: (i: number) => number,
    darkMax = 28,
    span = 6,
  ) => {
    const limit = Math.max(0, max - span);
    for (let i = 0; i <= limit; i++) {
      let ok = true;
      for (let k = 0; k < span; k++) {
        if (sample(i + k) < darkMax) {
          ok = false;
          break;
        }
      }
      if (ok) return i;
    }
    return 0;
  };

  const maxVert = Math.floor(h * (alreadyPortrait ? 0.1 : 0.45));
  const maxHorz = Math.floor(w * (alreadyPortrait ? 0.08 : 0.25));
  const darkMax = alreadyPortrait ? 18 : 28;
  /**
   * Also catch thin bright outer rims that hide a dark frame band just inside
   * (common on kids AI covers). If a dark run of >=4 samples sits near the
   * edge within `max`, crop through that whole near-edge zone.
   */
  const findNearEdgeBand = (
    max: number,
    sample: (i: number) => number,
    threshold = darkMax,
  ) => {
    const fromEdge = findContentStart(max, sample, threshold);
    let best = fromEdge;
    let i = 0;
    while (i < max) {
      if (sample(i) < threshold) {
        let j = i;
        while (j < max && sample(j) < threshold) j++;
        if (j - i >= 4) best = Math.max(best, j);
        i = Math.max(j, i + 1);
      } else {
        i++;
      }
    }
    return best;
  };
  const top = findNearEdgeBand(maxVert, (y) => rowAvg(y));
  const bottom = findNearEdgeBand(maxVert, (y) => rowAvg(h - 1 - y));
  const left = findNearEdgeBand(maxHorz, (x) => colAvg(x));
  const right = findNearEdgeBand(maxHorz, (x) => colAvg(w - 1 - x));

  const cropW = w - left - right;
  const cropH = h - top - bottom;
  if (
    top + bottom + left + right >= 6 &&
    cropW > w * 0.55 &&
    cropH > h * 0.45
  ) {
    const cropped = await sharp(input)
      .extract({ left, top, width: cropW, height: cropH })
      .toBuffer();
    return {
      buffer: cropped,
      trimmed: true,
      before,
      after: { width: cropW, height: cropH },
    };
  }
  return { buffer: input, trimmed: false, before, after: before };
}

/** Amazon-safe baseline JPEG (progressive/4:4:4 often fails KDP UI silently). */
async function toKdpJpeg(pipeline: sharp.Sharp): Promise<Buffer> {
  return pipeline
    .toColorspace("srgb")
    .jpeg({
      quality: 92,
      mozjpeg: false,
      chromaSubsampling: "4:2:0",
      progressive: false,
      force: true,
      trellisQuantisation: false,
      overshootDeringing: false,
      optimiseScans: false,
    })
    .toBuffer();
}

function applyStorefrontPolish(pipeline: sharp.Sharp): sharp.Sharp {
  return pipeline
    .modulate({ brightness: 1.02, saturation: 1.06 })
    .linear(1.04, -4)
    .sharpen({ sigma: 0.85, m1: 0.55, m2: 0.35 });
}

export type CoverFitMode = "cover" | "title-safe" | "stretch";

/** D2D / Draft2Digital tall-rectangle cover target. */
export const D2D_EBOOK_COVER = {
  idealWidth: 1600,
  idealHeight: 2400,
} as const;

/**
 * Stretch original to exact WxH (no crop) + light storefront polish → KDP-safe JPEG.
 */
export async function stretchPolishCover(
  input: Buffer,
  width: number,
  height: number,
  opts?: { storefrontPolish?: boolean },
): Promise<Buffer> {
  const polish = opts?.storefrontPolish !== false;
  let pipeline = sharp(input)
    .rotate()
    .removeAlpha()
    .resize(width, height, {
      fit: "fill",
      kernel: sharp.kernel.lanczos3,
    });
  if (polish) pipeline = applyStorefrontPolish(pipeline);
  return toKdpJpeg(pipeline);
}

async function sampleEdgeRgb(
  input: Buffer,
  edge: "top" | "bottom" | "left" | "right",
): Promise<{ r: number; g: number; b: number }> {
  const meta = await sharp(input).metadata();
  const w = meta.width || 1;
  const h = meta.height || 1;
  const strip =
    edge === "top" || edge === "bottom"
      ? await sharp(input)
          .extract({
            left: 0,
            top: edge === "top" ? 0 : Math.max(0, h - 2),
            width: w,
            height: Math.min(2, h),
          })
          .resize(32, 1, { fit: "fill" })
          .removeAlpha()
          .raw()
          .toBuffer()
      : await sharp(input)
          .extract({
            left: edge === "left" ? 0 : Math.max(0, w - 2),
            top: 0,
            width: Math.min(2, w),
            height: h,
          })
          .resize(1, 32, { fit: "fill" })
          .removeAlpha()
          .raw()
          .toBuffer();
  let r = 0;
  let g = 0;
  let b = 0;
  const n = Math.max(1, strip.length / 3);
  for (let i = 0; i < strip.length; i += 3) {
    r += strip[i];
    g += strip[i + 1];
    b += strip[i + 2];
  }
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}

/**
 * Square/wide → portrait FULL BOARD (no floating stamp, no title side-crop).
 * - Background: cover-scaled + blurred same art (fills every pixel — no grey bars)
 * - Foreground: sharp full source, width-fit with slight L/R inset (~5%) so titles
 *   sit inside ebook/KDP spacing — not jammed to the absolute edge, not side-cropped
 */
async function fitTitleSafeFullBleed(
  input: Buffer,
  width: number,
  height: number,
  opts?: { storefrontPolish?: boolean },
): Promise<Buffer> {
  const polish = opts?.storefrontPolish !== false;
  const rotated = await sharp(input).rotate().removeAlpha().toBuffer();
  const meta = await sharp(rotated).metadata();
  const sw = meta.width || 1;
  const sh = meta.height || 1;

  // Soft full-bleed backdrop from the same art (covers entire board)
  const backdrop = await sharp(rotated)
    .resize(width, height, {
      fit: "cover",
      position: "centre",
      kernel: sharp.kernel.lanczos3,
    })
    .blur(28)
    .modulate({ brightness: 0.92, saturation: 1.05 })
    .toBuffer();

  // Slight side breathing room (~4% each) so titles fit ebook safe spacing —
  // not jammed to the absolute edge, and not side-cropped.
  const sideInsetFrac = 0.04;
  const sidePad = Math.max(16, Math.round(width * sideInsetFrac));
  const contentW = Math.max(1, width - sidePad * 2);
  // Stretch sharp art to full board height (covers entire front). Slight L/R inset
  // only — titles stay inside ebook spacing; sides filled by blurred same-art rails.
  const artBuf = await sharp(rotated)
    .resize(contentW, height, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .toBuffer();
  let pipeline = sharp(backdrop).composite([{ input: artBuf, left: sidePad, top: 0 }]);
  if (polish) pipeline = applyStorefrontPolish(pipeline);
  return toKdpJpeg(pipeline);
}

/**
 * Find horizontal bounds for cover-crop centering.
 * Prefers the bright title band (upper-mid rows) so left/right title edges
 * stay balanced; falls back to stripping dark side gutters.
 */
export async function findHorizontalContentBounds(input: Buffer): Promise<{
  left: number;
  right: number;
  width: number;
  height: number;
  midX: number;
  /** True when a clear title span was found (used to refuse side-crop into glyphs). */
  titleFound: boolean;
  titleLeft: number;
  titleRight: number;
}> {
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const ch = info.channels;
  const lum = (x: number, y: number) => {
    const i = (y * w + x) * ch;
    return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  };
  const colAvg = (x: number) => {
    let s = 0;
    let n = 0;
    const step = Math.max(1, Math.floor(h / 48));
    for (let y = 0; y < h; y += step) {
      s += lum(x, y);
      n++;
    }
    return s / Math.max(1, n);
  };

  // Dark gutters (matte / dead bars) — slightly higher threshold catches charcoal bars
  const darkMax = 36;
  let gutterL = 0;
  while (gutterL < w * 0.4 && colAvg(gutterL) < darkMax) gutterL++;
  let gutterR = w - 1;
  while (gutterR > w * 0.6 && colAvg(gutterR) < darkMax) gutterR--;

  // Title band: bright glyphs in the UPPER stack only. Pick the contiguous run
  // nearest the image center; reject near-full-width runs (scene light / doorway).
  const y0 = Math.floor(h * 0.05);
  const y1 = Math.floor(h * 0.38);
  const yStep = Math.max(1, Math.floor((y1 - y0) / 28));
  const brightThresh = 150;
  const titleCols: number[] = [];
  for (let x = gutterL; x <= gutterR; x++) {
    let titleMax = 0;
    for (let y = y0; y <= y1; y += yStep) {
      titleMax = Math.max(titleMax, lum(x, y));
    }
    if (titleMax >= brightThresh) titleCols.push(x);
  }

  type Run = { l: number; r: number };
  const runs: Run[] = [];
  if (titleCols.length) {
    let runStart = titleCols[0];
    let prev = titleCols[0];
    const gapTol = Math.max(3, Math.round(w * 0.012));
    for (let i = 1; i < titleCols.length; i++) {
      const x = titleCols[i];
      if (x - prev <= gapTol) {
        prev = x;
      } else {
        runs.push({ l: runStart, r: prev });
        runStart = x;
        prev = x;
      }
    }
    runs.push({ l: runStart, r: prev });
  }

  const imgMid = (gutterL + gutterR) / 2;
  // Real cover titles are usually wide and near-centered. Do NOT reject edge-to-edge
  // titles (those need the title-safe path). Reject tiny bright blobs (lamps / props).
  const minTitleW = w * 0.28;
  const maxTitleW = w * 0.97;
  let best: Run | null = null;
  let bestScore = Infinity;
  for (const run of runs) {
    const rw = run.r - run.l + 1;
    if (rw < minTitleW || rw > maxTitleW) continue;
    const mid = (run.l + run.r) / 2;
    // Prefer wider + more centered; penalize off-center lamp/softbox hits hard
    const centerPen = Math.abs(mid - imgMid) / w;
    const score = centerPen * 2.2 - (rw / w) * 0.85;
    if (score < bestScore) {
      bestScore = score;
      best = run;
    }
  }

  let titleL = best ? best.l : w;
  let titleR = best ? best.r : 0;
  const titleFound = !!(best && titleR > titleL);
  let left = gutterL;
  let right = gutterR;
  // If we found a clear title span, use that (with small pad) so both letter edges are kept
  if (titleFound) {
    const pad = Math.max(8, Math.round((titleR - titleL) * 0.045));
    left = Math.max(gutterL, titleL - pad);
    right = Math.min(gutterR, titleR + pad);
  }

  if (right - left < w * 0.35) {
    left = gutterL;
    right = gutterR;
  }
  if (right - left < w * 0.35) {
    left = 0;
    right = w - 1;
  }

  return {
    left,
    right,
    width: w,
    height: h,
    midX: (left + right) / 2,
    titleFound,
    titleLeft: titleFound ? titleL : left,
    titleRight: titleFound ? titleR : right,
  };
}

/**
 * Fit art to exact size without stretching glyphs.
 * - Portrait sources: cover-crop (centre) when title won't clip
 * - Square/wide OR title would clip: title-safe full-board fit (slight L/R
 *   breathing room + edge-matched pads — no black stamp, no side-crop)
 */
async function fitCoverFill(
  input: Buffer,
  width: number,
  height: number,
  opts?: {
    storefrontPolish?: boolean;
    forceTitleSafe?: boolean;
  },
): Promise<{ buffer: Buffer; mode: CoverFitMode }> {
  const polish = opts?.storefrontPolish !== false;
  const rotated = await sharp(input).rotate().toBuffer();
  const meta = await sharp(rotated).metadata();
  const sw = meta.width || 1;
  const sh = meta.height || 1;

  const bounds = await findHorizontalContentBounds(rotated);

  const { data, info } = await sharp(rotated)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const chn = info.channels;
  const colAvg = (x: number) => {
    let s = 0;
    let n = 0;
    const step = Math.max(1, Math.floor(sh / 48));
    for (let y = 0; y < sh; y += step) {
      const i = (y * sw + x) * chn;
      s += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      n++;
    }
    return s / Math.max(1, n);
  };
  const darkMax = 36;
  let gL = 0;
  while (gL < sw * 0.4 && colAvg(gL) < darkMax) gL++;
  let gR = sw - 1;
  while (gR > sw * 0.6 && colAvg(gR) < darkMax) gR--;

  const contentLeft = gL;
  const contentRight = gR;
  const cw = Math.max(1, contentRight - contentLeft + 1);
  const content = await sharp(rotated)
    .extract({ left: contentLeft, top: 0, width: cw, height: sh })
    .toBuffer();

  const ch = sh;
  const contentAr = cw / ch;
  const targetAr = width / height;
  const titleW = bounds.titleFound
    ? Math.max(1, bounds.titleRight - bounds.titleLeft + 1)
    : 0;
  const visibleW = Math.min(cw, Math.max(1, Math.round((width * ch) / height)));
  // Portrait (taller than wide) → cover-fill so art hits all four edges.
  // Square/wide → blur-backdrop + slight side inset (keeps full title, fills board).
  const srcAr = cw / Math.max(1, ch);
  const isPortrait = ch >= cw * 1.2;
  const isWideOrSquare = !isPortrait && contentAr > targetAr * 1.12;
  const useTitleSafe = opts?.forceTitleSafe || isWideOrSquare;
  void titleW;
  void visibleW;
  void bounds;
  void srcAr;

  if (useTitleSafe) {
    const buffer = await fitTitleSafeFullBleed(content, width, height, {
      storefrontPolish: polish,
    });
    return { buffer, mode: "title-safe" };
  }

  let pipeline = sharp(content).resize(width, height, {
    fit: "cover",
    position: "centre",
    withoutEnlargement: false,
    kernel: sharp.kernel.lanczos3,
  });
  if (polish) pipeline = applyStorefrontPolish(pipeline);
  return { buffer: await toKdpJpeg(pipeline), mode: "cover" };
}

export async function prepareKdpCovers(
  sourceBuf: Buffer,
  opts: {
    title: string;
    formats: string;
    trim?: PaperbackTrim;
  },
): Promise<PreparedKdpCovers & { d2dJpg: Buffer }> {
  // Stretch+polish from the original only — no matte/letterbox crop path.
  const meta = await sharp(sourceBuf).metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  const source = analyzeEbookCoverDimensions(width, height, sourceBuf.length);

  const trim = opts.trim || suggestPaperbackTrim(opts.formats, opts.title);
  const paper = KDP_PAPERBACK_FRONT_300DPI[trim];

  const ebookJpg = await stretchPolishCover(
    sourceBuf,
    KDP_EBOOK_COVER.idealWidth,
    KDP_EBOOK_COVER.idealHeight,
  );
  const d2dJpg = await stretchPolishCover(
    sourceBuf,
    D2D_EBOOK_COVER.idealWidth,
    D2D_EBOOK_COVER.idealHeight,
  );
  const paperbackJpg = await stretchPolishCover(sourceBuf, paper.width, paper.height);
  const fitMode: CoverFitMode = "stretch";

  const ebookMeta = await sharp(ebookJpg).metadata();
  const paperMeta = await sharp(paperbackJpg).metadata();
  const d2dMeta = await sharp(d2dJpg).metadata();

  const reportText = [
    "COVER DIMENSION REPORT (stretch + polish — no crop)",
    "===================================================",
    "",
    `Source original: ${width}×${height} (${sourceBuf.length} bytes)`,
    `Source ebook-ready: ${source.ebookOk ? "YES" : "NO — stretched below"}`,
    `Source ideal: ${source.ebookIdeal ? "YES" : "NO"}`,
    ...(source.blockers.length ? source.blockers.map((b) => `  BLOCKER: ${b}`) : []),
    ...(source.warnings.length ? source.warnings.map((w) => `  WARN: ${w}`) : []),
    "",
    "Fit policy:",
    "  • STRETCH to exact store size (fit=fill) — no cropping",
    "  • Mild contrast / saturation / sharpen for thumbnails",
    "  • sRGB baseline JPEG 4:2:0 (KDP-safe)",
    "",
    `KDP ebook: cover-front-kdp.jpg / UPLOAD-2-COVER.jpg`,
    `  Size: ${ebookMeta.width}×${ebookMeta.height} (KDP ideal ${KDP_EBOOK_COVER.idealWidth}×${KDP_EBOOK_COVER.idealHeight})`,
    `  Fit: stretch | Bytes: ${ebookJpg.length}`,
    `  Use: KDP Kindle cover slot. FRONT ONLY.`,
    "",
    `D2D ebook: COVER-D2D-1600x2400.jpg`,
    `  Size: ${d2dMeta.width}×${d2dMeta.height} (D2D ${D2D_EBOOK_COVER.idealWidth}×${D2D_EBOOK_COVER.idealHeight})`,
    `  Fit: stretch | Bytes: ${d2dJpg.length}`,
    `  Use: Draft2Digital / Apple / Kobo / Google cover upload. FRONT ONLY.`,
    "",
    `Paperback front: cover-front-300dpi.jpg`,
    `  Trim: ${paper.label}`,
    `  Size: ${paperMeta.width}×${paperMeta.height} @ 300 DPI front panel`,
    `  Fit: stretch | Bytes: ${paperbackJpg.length}`,
    `  Use with KDP Cover Creator, OR full wrap PDF. FRONT ONLY — not a wrap.`,
    "",
    "Original kept as cover-front-original.* for reference.",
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
    fitMode,
    d2dJpg,
    matteTrimmed: undefined,
  };
}
