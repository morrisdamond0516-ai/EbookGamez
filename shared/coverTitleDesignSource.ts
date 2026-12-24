export const COVER_TITLE_DESIGN_SOURCES = [
  "content-studio",
  "title-perfection",
  "visual-intelligence",
  "cover-image-analyzer",
] as const;

export type CoverTitleDesignSource = (typeof COVER_TITLE_DESIGN_SOURCES)[number];
export type CoverTitlePaintPath = "overlay" | "embed";

export const COVER_TITLE_DESIGN_EXPERIMENTS: {
  source: CoverTitleDesignSource;
  paintPath: CoverTitlePaintPath;
  buttonLabel: string;
  detail: string;
}[] = [
  {
    source: "content-studio",
    paintPath: "overlay",
    buttonLabel: "AI Title Overlay + contentStudio.ts",
    detail: "Current overlay, plus cover analysis, font guide, and placement examples from contentStudio.ts.",
  },
  {
    source: "title-perfection",
    paintPath: "overlay",
    buttonLabel: "AI Title Overlay + title-perfection-engine.ts",
    detail: "Current overlay, plus Title Perfection colors, layout, and effects from the cover pixels.",
  },
  {
    source: "visual-intelligence",
    paintPath: "overlay",
    buttonLabel: "AI Title Overlay + visual-intelligence.ts",
    detail: "Current overlay, plus Visual Intelligence placement, colors, and complexity from the cover.",
  },
  {
    source: "cover-image-analyzer",
    paintPath: "overlay",
    buttonLabel: "AI Title Overlay + cover-image-analyzer.ts",
    detail: "Current overlay, plus empty-area placement and contrast colors from the cover analyzer.",
  },
  {
    source: "content-studio",
    paintPath: "embed",
    buttonLabel: "Title Embed Sync + contentStudio.ts",
    detail: "Current Title Embed Sync, plus font guide, placement examples, and typography direction. Remakes the cover.",
  },
  {
    source: "title-perfection",
    paintPath: "embed",
    buttonLabel: "Title Embed Sync + title-perfection-engine.ts",
    detail: "Makes untitled art, analyzes it with Title Perfection, then paints the title. Uses 2 image credits.",
  },
  {
    source: "visual-intelligence",
    paintPath: "embed",
    buttonLabel: "Title Embed Sync + visual-intelligence.ts",
    detail: "Makes untitled art, analyzes it with Visual Intelligence, then paints the title. Uses 2 image credits.",
  },
  {
    source: "cover-image-analyzer",
    paintPath: "embed",
    buttonLabel: "Title Embed Sync + cover-image-analyzer.ts",
    detail: "Makes untitled art, analyzes empty areas and colors, then paints the title. Uses 2 image credits.",
  },
];

export function normalizeCoverTitleDesignSource(value: unknown): CoverTitleDesignSource | null {
  return typeof value === "string" && (COVER_TITLE_DESIGN_SOURCES as readonly string[]).includes(value)
    ? (value as CoverTitleDesignSource)
    : null;
}

export function normalizeCoverTitlePaintPath(value: unknown): CoverTitlePaintPath {
  return value === "embed" ? "embed" : "overlay";
}
