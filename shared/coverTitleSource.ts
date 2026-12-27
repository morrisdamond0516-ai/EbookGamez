import { findReplitTitlePrompt } from "./replitTitlePromptHistory";

/**
 * One numbered list per title path, in the order the prompts were used.
 * Overlay #1–#9 and Embed #1–#2 are the Replit-era prompts (see replitTitlePromptHistory).
 * `fromMs` is when that prompt started being used (UTC), for guessing older covers from their file date.
 */
type TitleSourceStep = { kind: "Overlay" | "Embed" | "Replace"; number: number; promptId: string; label: string; fromMs?: number };

const t = (iso: string) => Date.parse(iso);

const TITLE_SOURCE_STEPS: TitleSourceStep[] = [
  { kind: "Overlay", number: 1, promptId: "replit-overlay-2026-02-17-first", label: "Replit, Feb 17 first", fromMs: t("2026-02-18T07:59:00Z") },
  { kind: "Overlay", number: 2, promptId: "replit-overlay-2026-02-18-open-space", label: "Replit, Feb 18 open space", fromMs: t("2026-02-18T23:56:00Z") },
  { kind: "Overlay", number: 3, promptId: "replit-overlay-2026-02-18-center", label: "Replit, Feb 18 center", fromMs: t("2026-02-19T01:28:00Z") },
  { kind: "Overlay", number: 4, promptId: "replit-overlay-2026-02-18-refined", label: "Replit, Feb 18 refined", fromMs: t("2026-02-19T02:27:00Z") },
  { kind: "Overlay", number: 5, promptId: "replit-overlay-2026-02-18-compact", label: "Replit, Feb 18 compact", fromMs: t("2026-02-19T03:32:00Z") },
  { kind: "Overlay", number: 6, promptId: "replit-overlay-2026-02-18-engraving", label: "Replit, Feb 18 engraving", fromMs: t("2026-02-19T04:13:00Z") },
  { kind: "Overlay", number: 7, promptId: "replit-overlay-2026-02-21-long-title", label: "Replit, Feb 21 long titles", fromMs: t("2026-02-22T07:26:00Z") },
  { kind: "Overlay", number: 8, promptId: "replit-overlay-2026-02-22-subtitle", label: "Replit, Feb 22 – Apr 14", fromMs: t("2026-02-23T02:42:00Z") },
  { kind: "Overlay", number: 9, promptId: "replit-overlay-2026-04-14-subtitle-15", label: "Replit, Apr 14 – Jun 3", fromMs: t("2026-04-15T07:00:00Z") },
  { kind: "Overlay", number: 10, promptId: "overlay-original-2026-06-26", label: "June 26 overlay, original", fromMs: t("2026-06-04T07:00:00Z") },
  { kind: "Overlay", number: 11, promptId: "overlay-original-2026-12-17", label: "December 17 overlay, original", fromMs: t("2026-12-18T06:07:00Z") },
  { kind: "Overlay", number: 12, promptId: "overlay-pre-2026-12-17", label: "June 26 overlay, edited Dec 21" },
  { kind: "Overlay", number: 13, promptId: "overlay-2026-12-17", label: "December 17 overlay, edited Dec 22" },
  { kind: "Overlay", number: 14, promptId: "current", label: "current overlay" },
  { kind: "Overlay", number: 15, promptId: "overlay-creative-2026-12-24", label: "current overlay + creative typography research" },
  { kind: "Overlay", number: 16, promptId: "overlay-art-study-2026-12-24", label: "creative overlay + colors and typefaces studied from the art" },
  { kind: "Overlay", number: 17, promptId: "overlay-composition-2026-12-24", label: "art study overlay + planned title pocket, safe box and line sizes" },
  { kind: "Overlay", number: 18, promptId: "overlay-concepts-2026-12-24", label: "composition overlay + four art-director design concepts, never repeating the last" },
  { kind: "Overlay", number: 19, promptId: "overlay-signature-2026-12-24", label: "signature title blended from every liked style, learning from approved covers" },
  { kind: "Overlay", number: 20, promptId: "overlay-book-signature-2026-12-24", label: "signature title designed from the book's concept and outline, centered title axis" },
  { kind: "Embed", number: 1, promptId: "replit-embed-2026-02-17", label: "Replit, Feb 17 – Apr 14", fromMs: 0 },
  { kind: "Embed", number: 2, promptId: "replit-embed-2026-04-14", label: "Replit, Apr 14 – Jun 3", fromMs: t("2026-04-15T07:00:00Z") },
  { kind: "Embed", number: 3, promptId: "embed-pre-2026-07-15", label: "June 26 Title Embed Sync", fromMs: t("2026-06-04T07:00:00Z") },
  { kind: "Embed", number: 4, promptId: "embed-2026-07-15", label: "July 15 Title Embed Sync", fromMs: t("2026-07-15T07:00:00Z") },
  { kind: "Embed", number: 5, promptId: "embed-2026-12-11", label: "December 11 Title Embed Sync", fromMs: t("2026-12-11T08:00:00Z") },
  { kind: "Embed", number: 6, promptId: "current-embed", label: "current code, embed experiment" },
  { kind: "Embed", number: 7, promptId: "embed-book-signature-2026-12-24", label: "remake untitled art, then Overlay #20 book-signature title" },
  { kind: "Replace", number: 1, promptId: "replace:replace-2026-12-11", label: "December 11 title replace", fromMs: 0 },
  { kind: "Replace", number: 2, promptId: "replace:current", label: "current title replace" },
];

export type CoverTitleSourceRecord = { buttonLabel: string; kind: string; promptId?: string; model?: string; createdAt: string };

export type CoverTitleSource = {
  /** Short card text, e.g. "Overlay #8" */
  short: string;
  /** Longer explanation for tooltips and the preview window */
  detail: string;
  /** false when the number was guessed from the file name and date */
  exact: boolean;
};

function stepFor(kind: TitleSourceStep["kind"], promptId: string): TitleSourceStep | undefined {
  return TITLE_SOURCE_STEPS.find((step) => step.kind === kind && step.promptId === promptId);
}

/** "Overlay #11" for a button's prompt id, so buttons carry the same number as the card label. */
export function titleSourceTag(kind: TitleSourceStep["kind"], promptId: string): string {
  const step = stepFor(kind, promptId);
  return step ? `${kind} #${step.number}` : kind;
}

function stepByDate(kind: TitleSourceStep["kind"], ms: number): TitleSourceStep | undefined {
  const dated = TITLE_SOURCE_STEPS.filter((step) => step.kind === kind && step.fromMs !== undefined && step.fromMs <= ms);
  return dated[dated.length - 1];
}

function fileDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function fromRecord(record: CoverTitleSourceRecord): CoverTitleSource {
  const kind: TitleSourceStep["kind"] = /replace/i.test(record.kind) ? "Replace" : /embed/i.test(record.kind) ? "Embed" : "Overlay";
  const replitKind = findReplitTitlePrompt(record.promptId)?.kind;
  const promptId = record.promptId;
  const step = promptId
    ? stepFor(replitKind === "embed" ? "Embed" : replitKind === "overlay" ? "Overlay" : kind, promptId)
      ?? TITLE_SOURCE_STEPS.find((s) => s.promptId === promptId || s.promptId === `replace:${promptId}`)
    : undefined;
  const when = new Date(record.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const short = step ? `${step.kind} #${step.number}` : kind;
  const model = record.model ? ` · ${record.model}` : "";
  return {
    short,
    detail: `${short}${step ? ` (${step.label})` : ""} — button: ${record.buttonLabel}${model} · ${when}`,
    exact: true,
  };
}

/**
 * What each cover style did with the title when it made the art (from the Replit + GitHub history of contentStudio.ts).
 * "ai" = the style's own image prompt painted the title; "code" = the style drew a title bar with code; "none" = art had no text.
 */
const COVER_STYLE_TITLE: Record<string, { name: string; title: "ai" | "code" | "none"; sinceMs?: number }> = {
  "classic-239": { name: "Classic 239", title: "ai", sinceMs: t("2026-02-08T07:59:00Z") },
  "dalle3-vivid": { name: "DALL-E 3 Vivid (Classic 239 code)", title: "ai", sinceMs: t("2026-02-08T07:59:00Z") },
  "test-style-b": { name: "Test B", title: "ai", sinceMs: t("2026-02-07T06:55:00Z") },
  "test-style-d": { name: "Test D (Vivid Painterly Pro + title)", title: "ai", sinceMs: t("2026-02-08T04:26:00Z") },
  "test-style-g": { name: "Test G (Artistic Compact + title)", title: "ai", sinceMs: t("2026-02-08T06:04:00Z") },
  "test-style-h": { name: "Test H", title: "ai", sinceMs: t("2026-02-09T05:53:00Z") },
  "test-style-e": { name: "Test E (Two-Tone title bar)", title: "code", sinceMs: t("2026-02-11T03:00:00Z") },
  "test-style-f": { name: "Test F (Two-Tone title bar)", title: "code", sinceMs: t("2026-02-09T01:55:00Z") },
  "standalone-scenes": { name: "Standalone Scenes", title: "code", sinceMs: t("2026-02-09T03:03:00Z") },
  "replit-cinematic": { name: "Classic Library 239 (Original)", title: "none" },
  "cinematic-openai": { name: "Cinematic via OpenAI", title: "none" },
  "artistic-painterly": { name: "Artistic Painterly", title: "none" },
  "artistic-compact": { name: "Artistic Compact", title: "none" },
  "vivid-atmospheric": { name: "Vivid Atmospheric", title: "none" },
  "vivid-painterly-pro": { name: "Vivid Painterly Pro", title: "none" },
  "atmospheric-cinema": { name: "Atmospheric Cinema", title: "none" },
  "experimental-239": { name: "Experimental 239", title: "none" },
  "classic-library-239": { name: "Replit Cinematic", title: "none" },
  "test-style-a": { name: "Test A", title: "none" },
  "test-style-c": { name: "Test C", title: "none" },
};

const TITLE_EMBED_SYNC_START_MS = t("2026-02-17T00:00:00Z");
/** From this commit on, regenerating only made the new art the cover when Title Embed Sync was on (or Standalone Scenes). */
const REGEN_COVER_ONLY_WITH_EMBED_MS = t("2026-03-18T23:56:00Z");
const MODEL_SWITCH_MS = t("2026-04-15T07:00:00Z");

/** Title Embed Sync used the framed (inset on a dark background) prompt until the July 15 full-bleed prompt. */
const FRAMED_EMBED_END_MS = t("2026-07-15T07:00:00Z");

function styleMadeTitle(styleId: string, ms: number, copied: boolean, framed: boolean): CoverTitleSource {
  const style = COVER_STYLE_TITLE[styleId] || { name: styleId, title: "none" as const };
  const when = ms ? fileDate(ms) : "unknown date";
  const copyNote = copied ? " This file is a copy pulled from the live site, so the date is the book's creation date." : "";
  const embedStep = ms ? stepByDate("Embed", ms) : undefined;
  const embedText = `Title Embed Sync Embed #${embedStep?.number ?? "?"} (${embedStep?.label ?? "Title Embed Sync"})`;
  const styleActive = style.title !== "none" && (!style.sinceMs || !ms || ms >= style.sinceMs);
  const model = ms && ms < MODEL_SWITCH_MS ? "gpt-image-1" : "the image model of that time";

  if (framed && ms >= TITLE_EMBED_SYNC_START_MS) {
    const sure = ms < FRAMED_EMBED_END_MS;
    return {
      short: `Embed #${embedStep?.number ?? "?"}${sure ? "" : "?"}`,
      detail: `${embedText}, made ${when}. The cover sits inside a dark frame, which is what the framed Title Embed Sync prompt asked for. Art style ${style.name}.${copyNote}`,
      exact: sure && !copied,
    };
  }
  if (style.title === "code" && styleActive && ms < TITLE_EMBED_SYNC_START_MS) {
    return {
      short: `Code title: ${style.name}`,
      detail: `Title bar drawn by code (not AI) by the ${style.name} cover style, made ${when}.${copyNote}`,
      exact: !copied,
    };
  }
  if (ms >= REGEN_COVER_ONLY_WITH_EMBED_MS) {
    return {
      short: `Embed #${embedStep?.number ?? "?"}?`,
      detail: `${embedText}, art style ${style.name}, made ${when}. After Mar 18 a regenerated cover only became the cover when Title Embed Sync was on.${styleActive && style.title === "ai" ? ` If it was off, the ${style.name} style painted the title itself.` : ""}${copyNote}`,
      exact: false,
    };
  }
  if (styleActive && style.title === "ai") {
    const maybeSync = ms >= TITLE_EMBED_SYNC_START_MS;
    return {
      short: `Style Embed: ${style.name}${maybeSync ? "?" : ""}`,
      detail: `Title painted by AI (${model}) inside the ${style.name} cover style prompt when the art was made, ${when}.${maybeSync ? ` Could instead be ${embedText} if that box was ticked.` : ""}${copyNote}`,
      exact: !maybeSync && !copied,
    };
  }
  if (ms >= TITLE_EMBED_SYNC_START_MS) {
    return {
      short: `Embed #${embedStep?.number ?? "?"}?`,
      detail: `${embedText}, art style ${style.name}, made ${when}. That style does not paint titles with AI, so the title most likely came from Title Embed Sync.${copyNote}`,
      exact: false,
    };
  }
  return {
    short: "No title in art?",
    detail: `${style.name} art made ${when}. That style made art with no text, and Title Embed Sync did not exist yet.${copyNote}`,
    exact: false,
  };
}

function fromFileName(coverUrl: string, coverStyleId: string | null | undefined, createdAt: string | Date | null | undefined, framed: boolean): CoverTitleSource {
  const file = coverUrl.split("?")[0].split("/").pop() || coverUrl;

  const titled = file.match(/^ai-(overlay|embed|retitle)-\d+-(?:(r-.+)-)?(\d{13})\./);
  if (titled) {
    const kind: TitleSourceStep["kind"] = titled[1] === "overlay" ? "Overlay" : titled[1] === "embed" ? "Embed" : "Replace";
    const ms = Number(titled[3]);
    if (titled[2]) {
      const step = stepFor(kind, titled[2].replace(/^r-/, "replit-"));
      if (step) return { short: `${kind} #${step.number}`, detail: `${kind} #${step.number} (${step.label}) — Replit history test button, made ${fileDate(ms)}`, exact: true };
    }
    const step = stepByDate(kind, ms);
    if (!step) return { short: kind, detail: `${kind}, made ${fileDate(ms)} (before the first recorded prompt)`, exact: false };
    return {
      short: `${kind} #${step.number}?`,
      detail: `${kind} #${step.number}? — likely ${step.label}, guessed from the file date ${fileDate(ms)} (no button record)`,
      exact: false,
    };
  }

  const styleArt = file.match(/^ai-bg-(.+?)-(?:retry-)?(\d{13})\./);
  if (styleArt) return styleMadeTitle(styleArt[1], Number(styleArt[2]), false, framed);

  const createdMs = createdAt ? new Date(createdAt).getTime() || 0 : 0;
  if (/^draft-\d+\.\w+$/.test(file) && coverStyleId) return styleMadeTitle(coverStyleId, createdMs, true, framed);

  const polish = file.match(/^christmas-polish-\d+-(\d{13})\./);
  if (polish) {
    return {
      short: "Polished copy",
      detail: `Storefront polish (crop/sharpen) of the earlier cover, made ${fileDate(Number(polish[1]))}. The title came from the cover it was copied from${coverStyleId ? ` (style ${COVER_STYLE_TITLE[coverStyleId]?.name || coverStyleId})` : ""}.`,
      exact: false,
    };
  }
  const twoTone = file.match(/^twotone-(\d{13})-/);
  if (twoTone) return { short: "Code title: Two-Tone bar", detail: `Title bar drawn by code (not AI) with the Two-Tone tool, made ${fileDate(Number(twoTone[1]))}.`, exact: true };
  const aiCover = file.match(/^ai-cover-(\d{13})\./);
  if (aiCover) return { short: "Code title: cover maker", detail: `Title text drawn by code (not AI) on top of AI art by the cover maker, made ${fileDate(Number(aiCover[1]))}.`, exact: true };
  const finalized = file.match(/^cover-\d+-(\d{13})\./);
  if (finalized) return { short: "Code title: Finalize cover", detail: `Title text drawn by code (not AI) with the Finalize Cover typography options, made ${fileDate(Number(finalized[1]))}.`, exact: true };
  if (/^ebook-\d+-cover\./.test(file)) return { short: "Original launch cover", detail: "One of the first launch-era covers (January 2026). The app did not record what made its title.", exact: false };
  if (/^classic-\d+\.\w+$/.test(file)) return { short: "Classic book cover", detail: "Public-domain classic cover image that was imported, not made by a title button.", exact: true };

  return { short: "Not recorded", detail: `The file name (${file}) does not say what made this title, and no button record exists.`, exact: false };
}

export function describeCoverTitleSource(
  draft: { coverUrl?: string | null; coverStyleId?: string | null; createdAt?: string | Date | null } | null | undefined,
  records: Record<string, CoverTitleSourceRecord> | undefined,
  frames?: Record<string, { framed: boolean }>,
): CoverTitleSource | null {
  const coverUrl = draft?.coverUrl;
  if (!coverUrl) return null;
  const record = records?.[coverUrl];
  return record ? fromRecord(record) : fromFileName(coverUrl, draft?.coverStyleId, draft?.createdAt, !!frames?.[coverUrl]?.framed);
}
