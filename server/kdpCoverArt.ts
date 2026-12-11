/**
 * KDP cover ART pipeline (all three formats: ebook, paperback, hardcover).
 *
 * Problem this solves: many stored covers are 1024x1024 "framed poster mockups"
 * (art inside a black frame + matte on a wall) or full-bleed squares. Centre-cropping
 * those to a portrait cover keeps the frame, cuts the title, or leaves flat bars.
 *
 * Policy:
 *  1. Find the REAL artwork rectangle inside any frame / matte / wall (detectArtRect).
 *  2. Never letterbox with flat bars. Crop slightly when aspect is close, otherwise extend the
 *     canvas with blended mirror+blur background (extendArt) — never a hard border.
 *  3. Same art feeds ebook (1600x2560), paperback front (+bleed) and hardcover front (+wrap).
 */
import sharp from "sharp";

export type ArtRect = { left: number; top: number; width: number; height: number };

export type ArtDetection = {
  rect: ArtRect;
  /** true when a frame/matte/wall was found around the art */
  framed: boolean;
  source: { width: number; height: number };
};

/** Mean absolute gradient per row (central columns) and per column (central rows). */
async function gradientProfiles(input: Buffer) {
  const { data, info } = await sharp(input)
    .rotate()
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const px = (x: number, y: number) => data[y * w + x];

  const x0 = Math.floor(w * 0.28);
  const x1 = Math.floor(w * 0.72);
  const y0 = Math.floor(h * 0.28);
  const y1 = Math.floor(h * 0.72);

  const rows = new Float64Array(h);
  for (let y = 1; y < h - 1; y++) {
    let s = 0;
    for (let x = x0; x < x1; x++) {
      s += Math.abs(px(x + 1, y) - px(x, y)) + Math.abs(px(x, y + 1) - px(x, y));
    }
    rows[y] = s / (x1 - x0);
  }
  const cols = new Float64Array(w);
  for (let x = 1; x < w - 1; x++) {
    let s = 0;
    for (let y = y0; y < y1; y++) {
      s += Math.abs(px(x + 1, y) - px(x, y)) + Math.abs(px(x, y + 1) - px(x, y));
    }
    cols[x] = s / (y1 - y0);
  }
  return { rows, cols, w, h };
}

function median(a: ArrayLike<number>): number {
  const arr = Array.from(a).sort((p, q) => p - q);
  return arr[Math.floor(arr.length / 2)] || 0;
}

/** First/last index where the profile stays above thr for `run` consecutive samples. */
function activeSpan(profile: Float64Array, thr: number, run: number): [number, number] {
  const n = profile.length;
  const ok = (i: number) => profile[i] > thr;
  let start = 0;
  for (let i = 0; i < n - run; i++) {
    let all = true;
    for (let k = 0; k < run; k++) {
      if (!ok(i + k)) {
        all = false;
        break;
      }
    }
    if (all) {
      start = i;
      break;
    }
  }
  let end = n - 1;
  for (let i = n - 1; i >= run; i--) {
    let all = true;
    for (let k = 0; k < run; k++) {
      if (!ok(i - k)) {
        all = false;
        break;
      }
    }
    if (all) {
      end = i;
      break;
    }
  }
  return [start, end];
}

/**
 * Matte-scan detection: the poster mockups have a perfectly flat near-black matte between the art
 * and the frame. Scan outward from the centre along many lines; the art edge is where a long flat
 * dark run begins. Median across scan lines is robust to dark art regions.
 */
async function detectByMatteScan(input: Buffer): Promise<ArtRect | null> {
  const { data, info } = await sharp(input).rotate().removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const at = (x: number, y: number) => data[y * w + x];
  const DARK = 44; // matte is grainy near-black (values ~0-35)
  const SPIKE = 70; // tolerate isolated grain/bevel spikes below this
  const RUN = Math.max(18, Math.round(Math.min(w, h) * 0.022));

  /** Scan from `start` toward `end` (exclusive); return index where a long dark run begins. */
  function scan(get: (i: number) => number, start: number, end: number): number | null {
    const dir = end > start ? 1 : -1;
    let run = 0;
    let runStart = -1;
    let spikes = 0;
    for (let i = start; i !== end; i += dir) {
      const v = get(i);
      if (v < DARK) {
        if (run === 0) runStart = i;
        run++;
        spikes = 0;
        if (run >= RUN) return runStart;
      } else if (v < SPIKE && run > 0 && spikes < 2) {
        spikes++;
        run++;
        if (run >= RUN) return runStart;
      } else {
        run = 0;
        spikes = 0;
      }
    }
    return null;
  }

  const lines = 25;
  const lefts: number[] = [];
  const rights: number[] = [];
  const tops: number[] = [];
  const bottoms: number[] = [];
  for (let k = 0; k < lines; k++) {
    const t = 0.3 + (0.4 * k) / (lines - 1);
    const y = Math.floor(h * t);
    const x = Math.floor(w * t);
    const l = scan((i) => at(i, y), Math.floor(w / 2), -1);
    const r = scan((i) => at(i, y), Math.floor(w / 2), w);
    const tp = scan((i) => at(x, i), Math.floor(h / 2), -1);
    const b = scan((i) => at(x, i), Math.floor(h / 2), h);
    if (l !== null) lefts.push(l);
    if (r !== null) rights.push(r);
    if (tp !== null) tops.push(tp);
    if (b !== null) bottoms.push(b);
  }
  const need = Math.floor(lines * 0.6);
  const med = (a: number[]) => median(a);
  const mad = (a: number[]) => {
    const m = med(a);
    return med(a.map((v) => Math.abs(v - m)));
  };
  const sides = [
    { n: lefts, dim: w, name: "left" },
    { n: rights, dim: w, name: "right" },
    { n: tops, dim: h, name: "top" },
    { n: bottoms, dim: h, name: "bottom" },
  ];
  const ok = sides.map((s) => s.n.length >= need && mad(s.n) <= s.dim * 0.025);
  if (ok.filter(Boolean).length < 3) return null;

  const left = ok[0] ? med(lefts) + 1 : 0;
  const right = ok[1] ? med(rights) - 1 : w - 1;
  const top = ok[2] ? med(tops) + 1 : 0;
  const bottom = ok[3] ? med(bottoms) - 1 : h - 1;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Locate the actual artwork inside a framed mockup. Returns the full image when no frame exists.
 * `manual` overrides detection (use when a title needs a hand-set rect).
 */
export async function detectArtRect(input: Buffer, manual?: ArtRect): Promise<ArtDetection> {
  const meta = await sharp(input).rotate().metadata();
  const W = meta.width || 0;
  const H = meta.height || 0;
  if (manual) return { rect: manual, framed: true, source: { width: W, height: H } };

  const scanned = await detectByMatteScan(input);
  if (scanned) {
    const inset = 2;
    const rect = {
      left: scanned.left + (scanned.left > 0 ? inset : 0),
      top: scanned.top + (scanned.top > 0 ? inset : 0),
      width: scanned.width - (scanned.left > 0 ? inset : 0) - (scanned.left + scanned.width < W - 1 ? inset : 0),
      height: scanned.height - (scanned.top > 0 ? inset : 0) - (scanned.top + scanned.height < H - 1 ? inset : 0),
    };
    const areaFrac = (rect.width * rect.height) / (W * H);
    if (rect.width > W * 0.3 && rect.height > H * 0.3 && areaFrac < 0.92) {
      return { rect, framed: true, source: { width: W, height: H } };
    }
  }
  return { rect: { left: 0, top: 0, width: W, height: H }, framed: false, source: { width: W, height: H } };
}

/**
 * Per-draft coarse art rectangles (source pixel coords x0,y0,x1,y1) read from the stored 1024x1024
 * mockups. `null` = full-bleed art (no frame). Edges are snapped to the real matte→art step and
 * pulled inward when the art edge is as dark as the matte (nothing visible to snap to).
 */
export const COARSE_ART_RECTS: Record<number, [number, number, number, number] | null> = {};

/**
 * Refine a coarse rect: snap each edge to the strongest matte→art luminance step nearby.
 * Dark art that blends into the matte falls back to coarse + a generous inward inset.
 */
export async function snapArtRect(
  input: Buffer,
  coarse: [number, number, number, number],
  opts: { win?: number; darkInsetFrac?: number } = {},
): Promise<{ rect: ArtRect; snapped: Record<"left" | "top" | "right" | "bottom", boolean> }> {
  const win = opts.win ?? 42;
  const darkInset = opts.darkInsetFrac ?? 0.035;
  const { data, info } = await sharp(input).rotate().removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const at = (x: number, y: number) => data[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  const [x0, y0, x1, y1] = coarse;
  const cw = x1 - x0;
  const ch = y1 - y0;
  const bandY0 = Math.round(y0 + ch * 0.25);
  const bandY1 = Math.round(y0 + ch * 0.75);
  const bandX0 = Math.round(x0 + cw * 0.25);
  const bandX1 = Math.round(x0 + cw * 0.75);

  const colMean = (x: number) => {
    let s = 0;
    for (let y = bandY0; y < bandY1; y++) s += at(x, y);
    return s / (bandY1 - bandY0);
  };
  const rowMean = (y: number) => {
    let s = 0;
    for (let x = bandX0; x < bandX1; x++) s += at(x, y);
    return s / (bandX1 - bandX0);
  };
  const avg = (get: (i: number) => number, a: number, b: number) => {
    let s = 0;
    let n = 0;
    for (let i = a; i <= b; i++) {
      s += get(i);
      n++;
    }
    return s / n;
  };

  /** side: inside is toward +dir. Returns snapped coordinate of the first art pixel, or null. */
  function snap(get: (i: number) => number, approx: number, dirInside: 1 | -1, limit: number): number | null {
    const ds = new Map<number, number>();
    let best = -Infinity;
    for (let t = approx - win; t <= approx + win; t++) {
      if (t < 8 || t > limit - 8) continue;
      const inside = dirInside === 1 ? avg(get, t + 2, t + 9) : avg(get, t - 9, t - 2);
      const outside = dirInside === 1 ? avg(get, t - 9, t - 2) : avg(get, t + 2, t + 9);
      const d = inside - outside;
      ds.set(t, d);
      if (d > best) best = d;
    }
    if (best < 9) return null;
    // Prefer the INNERMOST strong step (art edge) over a brighter frame bevel further out.
    const thr = Math.max(9, best * 0.4);
    let pick: number | null = null;
    for (const [t, d] of ds) {
      if (d < thr) continue;
      if ((ds.get(t - 1) ?? -Infinity) > d || (ds.get(t + 1) ?? -Infinity) > d) continue; // local max only
      if (pick === null) pick = t;
      else if (dirInside === 1 ? t > pick : t < pick) pick = t;
    }
    return pick;
  }

  const l = snap(colMean, x0, 1, w);
  const r = snap(colMean, x1, -1, w);
  const t = snap(rowMean, y0, 1, h);
  const b = snap(rowMean, y1, -1, h);

  const insetX = Math.round(cw * darkInset);
  const insetY = Math.round(ch * darkInset);
  const left = l !== null ? l + 3 : x0 + insetX;
  const right = r !== null ? r - 3 : x1 - insetX;
  const top = t !== null ? t + 3 : y0 + insetY;
  const bottom = b !== null ? b - 3 : y1 - insetY;
  return {
    rect: {
      left: Math.max(0, left),
      top: Math.max(0, top),
      width: Math.min(w, right) - Math.max(0, left),
      height: Math.min(h, bottom) - Math.max(0, top),
    },
    snapped: { left: l !== null, top: t !== null, right: r !== null, bottom: b !== null },
  };
}

/** Legacy gradient detector (unused; kept for reference). */
async function detectByGradient(input: Buffer): Promise<ArtDetection> {
  const meta = await sharp(input).rotate().metadata();
  const W = meta.width || 0;
  const H = meta.height || 0;
  const { rows, cols, w, h } = await gradientProfiles(input);

  // Adaptive threshold: a fraction of the median texture in the middle of the image,
  // clamped so matte grain (<~1) never counts as art.
  const midRows = rows.slice(Math.floor(h * 0.35), Math.floor(h * 0.65));
  const midCols = cols.slice(Math.floor(w * 0.35), Math.floor(w * 0.65));
  const thrR = Math.min(4, Math.max(1.4, median(midRows) * 0.22));
  const thrC = Math.min(4, Math.max(1.4, median(midCols) * 0.22));

  const runR = Math.max(10, Math.round(h * 0.025));
  const runC = Math.max(10, Math.round(w * 0.025));
  let [top, bottom] = activeSpan(rows, thrR, runR);
  let [left, right] = activeSpan(cols, thrC, runC);

  const inset = 2; // keep clear of frame bevel anti-aliasing
  if (top > 0) top += inset;
  if (left > 0) left += inset;
  if (bottom < h - 1) bottom -= inset;
  if (right < w - 1) right -= inset;

  const rw = right - left + 1;
  const rh = bottom - top + 1;
  const areaFrac = (rw * rh) / (w * h);
  const insetFrac = Math.max(top / h, left / w, (h - 1 - bottom) / h, (w - 1 - right) / w);

  // Sanity: reject silly results, treat as full-bleed
  if (rw < w * 0.35 || rh < h * 0.35 || areaFrac > 0.9 || insetFrac < 0.025) {
    return { rect: { left: 0, top: 0, width: w, height: h }, framed: false, source: { width: w, height: h } };
  }
  return { rect: { left, top, width: rw, height: rh }, framed: true, source: { width: w, height: h } };
}

export async function cropArt(input: Buffer, rect: ArtRect): Promise<Buffer> {
  return sharp(input).rotate().extract(rect).png().toBuffer();
}

/** Crop width (keeping the centre) to reach target aspect, never more than maxFrac of the width. */
async function cropToAspect(art: Buffer, targetAspect: number, maxFrac: number): Promise<Buffer> {
  const m = await sharp(art).metadata();
  const w = m.width || 0;
  const h = m.height || 0;
  const aspect = w / h;
  if (aspect <= targetAspect) return art; // already narrower — extension handles the rest
  const wantW = Math.round(h * targetAspect);
  const minW = Math.round(w * (1 - maxFrac));
  const newW = Math.max(wantW, minW);
  const left = Math.round((w - newW) / 2);
  return sharp(art).extract({ left, top: 0, width: newW, height: h }).png().toBuffer();
}

/**
 * Extend the canvas by mirror+blur so there is NO hard border.
 * The original art is feathered over the blurred mirror so the seam is invisible.
 */
export async function extendArt(
  art: Buffer,
  ext: { top?: number; bottom?: number; left?: number; right?: number },
): Promise<Buffer> {
  const e = { top: ext.top || 0, bottom: ext.bottom || 0, left: ext.left || 0, right: ext.right || 0 };
  if (!e.top && !e.bottom && !e.left && !e.right) return art;
  const m = await sharp(art).metadata();
  const w = m.width || 0;
  const h = m.height || 0;
  const W = w + e.left + e.right;
  const H = h + e.top + e.bottom;

  // Mirror pad can only reflect up to the image size; for bigger extensions chain a second pass.
  let padded = art;
  let curW = w;
  let curH = h;
  const todo = { ...e };
  for (let guard = 0; guard < 4; guard++) {
    const step = {
      top: Math.min(todo.top, Math.floor(curH * 0.9)),
      bottom: Math.min(todo.bottom, Math.floor(curH * 0.9)),
      left: Math.min(todo.left, Math.floor(curW * 0.9)),
      right: Math.min(todo.right, Math.floor(curW * 0.9)),
    };
    if (!step.top && !step.bottom && !step.left && !step.right) break;
    padded = await sharp(padded)
      .extend({ ...step, extendWith: "mirror" })
      .png()
      .toBuffer();
    curW += step.left + step.right;
    curH += step.top + step.bottom;
    todo.top -= step.top;
    todo.bottom -= step.bottom;
    todo.left -= step.left;
    todo.right -= step.right;
  }

  const sigma = Math.max(10, Math.round(Math.max(W, H) * 0.012));
  const blurred = await sharp(padded).blur(sigma).png().toBuffer();

  // Feathered mask for the original: opaque inside, fading at edges that touch an extension.
  const feather = Math.max(24, Math.round(Math.min(w, h) * 0.05));
  const ry = new Float32Array(h);
  const rx = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    let a = 1;
    if (e.top) a = Math.min(a, y / feather);
    if (e.bottom) a = Math.min(a, (h - 1 - y) / feather);
    ry[y] = a;
  }
  for (let x = 0; x < w; x++) {
    let a = 1;
    if (e.left) a = Math.min(a, x / feather);
    if (e.right) a = Math.min(a, (w - 1 - x) / feather);
    rx[x] = a;
  }
  const mask = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++) {
    const ay = ry[y];
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const a = ay < rx[x] ? ay : rx[x];
      mask[row + x] = a <= 0 ? 0 : a >= 1 ? 255 : Math.round(a * 255);
    }
  }
  const maskPng = await sharp(mask, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer();
  const origFeathered = await sharp(art)
    .removeAlpha()
    .ensureAlpha()
    .composite([{ input: maskPng, blend: "dest-in" }])
    .png()
    .toBuffer();

  return sharp(blurred)
    .composite([{ input: origFeathered, left: e.left, top: e.top }])
    .removeAlpha()
    .png()
    .toBuffer();
}

export type CoverArtOptions = {
  /** Max fraction of art width that may be cropped to reach the target aspect (default 0.16). */
  maxSideCrop?: number;
  /** Manual art rectangle override (source pixel coords). */
  manualRect?: ArtRect;
  /** Source is already full-bleed art — skip frame detection. */
  fullBleed?: boolean;
  /** Pixels pulled in from a hand-measured rect (default 7). */
  safetyInset?: number;
};

/** Upscale (or downscale) with a gentle sharpen so the image stays crisp. */
async function resizeSharp(input: Buffer, width: number, height: number): Promise<Buffer> {
  const m = await sharp(input).metadata();
  const scale = width / (m.width || width);
  let pipe = sharp(input).resize(width, height, { fit: "fill", kernel: "lanczos3" });
  if (scale > 1.4) pipe = pipe.sharpen({ sigma: 0.9, m1: 0.8, m2: 1.4 });
  else pipe = pipe.sharpen({ sigma: 0.6 });
  return pipe.toBuffer();
}

export type CoverArtSet = {
  detection: ArtDetection;
  artWidth: number;
  artHeight: number;
  /** 1600x2560 ebook JPG */
  ebookJpg: Buffer;
  /** 1800x2700 paperback trim front (no bleed), for Cover Creator */
  paperFront300Jpg: Buffer;
  /** Front panel incl. 0.125" bleed on top/right/bottom: 1838x2775 (6.125x9.25 @300) PNG */
  paperFrontBleedPng: Buffer;
  /** Hardcover front incl. 0.591" wrap on top/right/bottom: board 6.197x9.236 + wrap */
  hardFrontPng: Buffer;
  hardFrontWidth: number;
  hardFrontHeight: number;
  notes: string[];
};

const DPI = 300;
const inPx = (n: number) => Math.round(n * DPI);

export const HARDCOVER_6X9 = {
  boardW: 6.197,
  boardH: 9.236,
  wrap: 0.591,
  hinge: 0.394,
  spineExtra: 0.189,
};

/**
 * Build every front-cover variant from ONE detected piece of art.
 * Visible area is always filled by art (crop ≤ maxSideCrop) — extra canvas is blended extension.
 */
export async function buildCoverArtSet(source: Buffer, opts: CoverArtOptions = {}): Promise<CoverArtSet> {
  const notes: string[] = [];
  const srcMeta = await sharp(source).rotate().metadata();
  const detection: ArtDetection = opts.fullBleed
    ? {
        rect: { left: 0, top: 0, width: srcMeta.width || 0, height: srcMeta.height || 0 },
        framed: false,
        source: { width: srcMeta.width || 0, height: srcMeta.height || 0 },
      }
    : await detectArtRect(source, opts.manualRect);
  if (detection.framed && opts.manualRect) {
    // Hand-measured rects may sit a few px on the frame bevel: pull in so no frame line survives.
    const s = opts.safetyInset ?? 7;
    detection.rect = {
      left: detection.rect.left + s,
      top: detection.rect.top + s,
      width: detection.rect.width - 2 * s,
      height: detection.rect.height - 2 * s,
    };
  }
  const art0 = detection.framed ? await cropArt(source, detection.rect) : await sharp(source).rotate().png().toBuffer();
  const am = await sharp(art0).metadata();
  const artWidth = am.width || 0;
  const artHeight = am.height || 0;
  notes.push(
    detection.framed
      ? `Frame/matte removed: art ${artWidth}x${artHeight} found inside ${detection.source.width}x${detection.source.height} source`
      : `No frame found: using full ${artWidth}x${artHeight} image`,
  );

  // Framed art keeps more width (titles sit close to the edges); full-bleed squares may lose more.
  const maxCrop = opts.maxSideCrop ?? (detection.framed ? 0.06 : 0.16);

  /** Fit art into a visible W×H box: crop sides a little, extend top/bottom if still too wide. */
  async function fitVisible(W: number, H: number): Promise<Buffer> {
    const target = W / H;
    let cropped = await cropToAspect(art0, target, maxCrop);
    {
      // Art narrower than the target: trim a little top/bottom instead of mirroring sideways
      // (mirroring duplicates title letters). Up to 12% of height, centred slightly high.
      const m0 = await sharp(cropped).metadata();
      const w0 = m0.width || 1;
      const h0 = m0.height || 1;
      if (w0 / h0 < target * 0.99) {
        const wantH = Math.max(Math.round(w0 / target), Math.round(h0 * 0.88));
        const trimTotal = h0 - wantH;
        const topCut = Math.round(trimTotal * 0.45);
        cropped = await sharp(cropped).extract({ left: 0, top: topCut, width: w0, height: wantH }).png().toBuffer();
      }
    }
    const cm = await sharp(cropped).metadata();
    const cw = cm.width || 1;
    const ch = cm.height || 1;
    const aspect = cw / ch;
    if (aspect > target * 1.01) {
      // still wider than target → scale to width, extend vertically
      const scaledH = Math.round(W / aspect);
      const scaled = await resizeSharp(cropped, W, scaledH);
      const extTotal = H - scaledH;
      const extTop = Math.floor(extTotal / 2);
      return extendArt(scaled, { top: extTop, bottom: extTotal - extTop });
    }
    if (aspect < target * 0.99) {
      // narrower than target → scale to height, extend sideways
      const scaledW = Math.round(H * aspect);
      const scaled = await resizeSharp(cropped, scaledW, H);
      const extTotal = W - scaledW;
      const extL = Math.floor(extTotal / 2);
      return extendArt(scaled, { left: extL, right: extTotal - extL });
    }
    return resizeSharp(cropped, W, H);
  }

  // --- Ebook 1600x2560
  const ebookPng = await fitVisible(1600, 2560);
  const ebookJpg = await sharp(ebookPng).jpeg({ quality: 93, mozjpeg: true }).toBuffer();

  // --- Paperback front trim 6x9 @300 = 1800x2700, plus 0.125" bleed on top/right/bottom
  const bleed = inPx(0.125);
  const trimW = inPx(6);
  const trimH = inPx(9);
  const trimPng = await fitVisible(trimW, trimH);
  const paperFront300Jpg = await sharp(trimPng).jpeg({ quality: 93, mozjpeg: true }).toBuffer();
  const paperFrontBleedPng = await extendArt(trimPng, { top: bleed, bottom: bleed, right: bleed });

  // --- Hardcover front: board 6.197x9.236 plus 0.591" wrap on top/right/bottom
  const boardW = inPx(HARDCOVER_6X9.boardW);
  const boardH = inPx(HARDCOVER_6X9.boardH);
  const wrap = inPx(HARDCOVER_6X9.wrap);
  const boardPng = await fitVisible(boardW, boardH);
  const hardFrontPng = await extendArt(boardPng, { top: wrap, bottom: wrap, right: wrap });
  const hm = await sharp(hardFrontPng).metadata();

  return {
    detection,
    artWidth,
    artHeight,
    ebookJpg,
    paperFront300Jpg,
    paperFrontBleedPng,
    hardFrontPng,
    hardFrontWidth: hm.width || 0,
    hardFrontHeight: hm.height || 0,
    notes,
  };
}
