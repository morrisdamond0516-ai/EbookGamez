/**
 * Amazon KDP cover / image dimension rules + helpers.
 * Sources: kdp.amazon.com help G200645690, G6GTK3T3NUHKLEFX, G201857950
 */

export const KDP_EBOOK_COVER = {
  /** Ideal upload size (width × height) */
  idealWidth: 1600,
  idealHeight: 2560,
  /** Hard minimums (KDP rejects / hides below these) */
  minWidth: 625,
  minHeight: 1000,
  /** Absolute max per side */
  maxSide: 10_000,
  /** Longest side must be ≥ this or cover won't display */
  minLongestSide: 500,
  /** Ideal height/width ratio */
  idealRatio: 1.6,
  maxFileBytes: 50 * 1024 * 1024,
} as const;

/** Front-panel pixels at 300 DPI for common paperback trims (no bleed — Cover Creator / wrap adds bleed). */
export const KDP_PAPERBACK_FRONT_300DPI = {
  "6x9": { width: 1800, height: 2700, label: '6" × 9" (novels / guides)' },
  "8.5x11": { width: 2550, height: 3300, label: '8.5" × 11" (workbooks / coloring)' },
} as const;

export type PaperbackTrim = keyof typeof KDP_PAPERBACK_FRONT_300DPI;

export type CoverDimensionReport = {
  width: number;
  height: number;
  bytes: number;
  ratio: number;
  ebookOk: boolean;
  ebookIdeal: boolean;
  blockers: string[];
  warnings: string[];
};

export function suggestPaperbackTrim(formats: string, title: string): PaperbackTrim {
  if (/coloring|workbook|kindergarten|grade\s*\d|mathematics|reading & writing/i.test(title)) {
    return "8.5x11";
  }
  if (formats === "paperback") return "8.5x11";
  return "6x9";
}

/** Analyze raw cover pixels against KDP ebook marketing-cover rules. */
export function analyzeEbookCoverDimensions(
  width: number,
  height: number,
  bytes: number,
): CoverDimensionReport {
  const ratio = width > 0 ? height / width : 0;
  const longest = Math.max(width, height);
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (width < 1 || height < 1) {
    blockers.push("Cover image is empty or unreadable.");
  }
  if (longest < KDP_EBOOK_COVER.minLongestSide) {
    blockers.push(
      `Cover longest side is ${longest}px — KDP requires at least ${KDP_EBOOK_COVER.minLongestSide}px (cover will not display).`,
    );
  }
  if (width < KDP_EBOOK_COVER.minWidth || height < KDP_EBOOK_COVER.minHeight) {
    blockers.push(
      `Cover ${width}×${height} is below KDP minimum ${KDP_EBOOK_COVER.minWidth}×${KDP_EBOOK_COVER.minHeight}. Will be rejected or look blurry.`,
    );
  }
  if (width > KDP_EBOOK_COVER.maxSide || height > KDP_EBOOK_COVER.maxSide) {
    blockers.push(
      `Cover exceeds KDP max ${KDP_EBOOK_COVER.maxSide}px per side (${width}×${height}).`,
    );
  }
  if (bytes > KDP_EBOOK_COVER.maxFileBytes) {
    blockers.push(`Cover file is ${(bytes / 1024 / 1024).toFixed(1)}MB — KDP max is 50MB.`);
  }

  const nearIdeal =
    width >= KDP_EBOOK_COVER.idealWidth * 0.95 &&
    height >= KDP_EBOOK_COVER.idealHeight * 0.95;
  if (!nearIdeal && blockers.length === 0) {
    warnings.push(
      `Cover ${width}×${height} is below recommended ${KDP_EBOOK_COVER.idealWidth}×${KDP_EBOOK_COVER.idealHeight}. KDP may show a quality warning — pack export resizes to ideal.`,
    );
  }
  if (ratio < 1.4 || ratio > 1.9) {
    warnings.push(
      `Aspect ratio ${ratio.toFixed(2)} (height/width) is outside ideal ~1.6:1. Export fills 1600×2560 with cover-fit (crops edges — no letterbox bars).`,
    );
  }

  return {
    width,
    height,
    bytes,
    ratio,
    ebookOk: blockers.length === 0,
    ebookIdeal: nearIdeal && Math.abs(ratio - KDP_EBOOK_COVER.idealRatio) < 0.15,
    blockers,
    warnings,
  };
}

export function kdpDimensionChecklistText(): string {
  return [
    "KDP IMAGE DIMENSION RULES (do not skip)",
    "======================================",
    "",
    "EBOOK marketing cover (separate JPG upload):",
    `  Ideal:   ${KDP_EBOOK_COVER.idealWidth} × ${KDP_EBOOK_COVER.idealHeight} px (ratio ~1.6:1)`,
    `  Minimum: ${KDP_EBOOK_COVER.minWidth} × ${KDP_EBOOK_COVER.minHeight} px`,
    `  Max side: ${KDP_EBOOK_COVER.maxSide} px | Max file: 50 MB`,
    "  Format: JPEG preferred, RGB, FRONT ONLY (no spine/back)",
    "  Hard fail: longest side under 500 px",
    "",
    "PAPERBACK interior images:",
    "  All images ≥ 300 DPI at final print size",
    "  Max file 650 MB for interior PDF",
    "",
    "PAPERBACK front panel @ 300 DPI (before wrap/bleed):",
    '  6×9" novels/guides:     1800 × 2700 px',
    '  8.5×11" workbooks/art:  2550 × 3300 px',
    "  Full wrap PDF = back + spine + front + 0.125\" bleed — use KDP Cover Creator OR calculator",
    "",
    "This pack writes:",
    "  ebook/cover-front-kdp.jpg          → exactly 1600×2560 (safe for Kindle upload)",
    "  paperback/cover-front-300dpi.jpg   → trim front at 300 DPI (feed into Cover Creator)",
    "",
  ].join("\n");
}
