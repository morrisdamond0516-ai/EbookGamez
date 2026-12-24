/**
 * Title prompts recovered from the Replit git history (Jan–Jun 2026, before the July move to GitHub).
 * Each entry is one distinct prompt design, sent word for word with the image model used at that time.
 */
export type ReplitTitlePromptKind = "overlay" | "embed";

export type ReplitTitlePromptId =
  | "replit-overlay-2026-02-17-first"
  | "replit-overlay-2026-02-18-open-space"
  | "replit-overlay-2026-02-18-center"
  | "replit-overlay-2026-02-18-refined"
  | "replit-overlay-2026-02-18-compact"
  | "replit-overlay-2026-02-18-engraving"
  | "replit-overlay-2026-02-21-long-title"
  | "replit-overlay-2026-02-22-subtitle"
  | "replit-overlay-2026-04-14-subtitle-15"
  | "replit-embed-2026-02-17"
  | "replit-embed-2026-04-14";

/** The app's Dec 11, 2026 image model migration (git 8b52ef3): what replaced each retired model. */
export const RETIRED_IMAGE_MODEL_REPLACEMENT: Record<string, string> = {
  "gpt-image-1.5": "gpt-image-2.6-sunburst",
  "gpt-image-1": "gpt-image-2",
};

/**
 * Which OpenAI connection the original code used (Replit git history): Overlay #1–#8 and Embed #1 went through
 * Replit's built-in AI connection (openaiReplit); from Apr 15 the code used the app's own OpenAI key.
 */
export function replitPromptConnection(id: string): "replit" | "direct" {
  return id === "replit-overlay-2026-04-14-subtitle-15" || id === "replit-embed-2026-04-14" ? "direct" : "replit";
}

/** "gpt-image-1, retired, now sent to gpt-image-2" for button text. */
export function replitModelNote(model: string): string {
  const replacement = RETIRED_IMAGE_MODEL_REPLACEMENT[model];
  return replacement ? `${model} (retired), now sent to ${replacement}` : model;
}

export type ReplitTitlePrompt = {
  id: ReplitTitlePromptId;
  kind: ReplitTitlePromptKind;
  buttonLabel: string;
  inUse: string;
  model: "gpt-image-1" | "gpt-image-1.5";
  detail: string;
};

export const REPLIT_TITLE_PROMPTS: ReplitTitlePrompt[] = [
  {
    id: "replit-overlay-2026-02-17-first",
    kind: "overlay",
    buttonLabel: "Replit Overlay #1 (Feb 17, first)",
    inUse: "Feb 17, 11:59 PM – Feb 18, 3:56 PM",
    model: "gpt-image-1",
    detail: "The very first overlay prompt: centered, prominent and elegant, 15% margin.",
  },
  {
    id: "replit-overlay-2026-02-18-open-space",
    kind: "overlay",
    buttonLabel: "Replit Overlay #2 (Feb 18, open space)",
    inUse: "Feb 18, 3:56 PM – 5:28 PM",
    model: "gpt-image-1",
    detail: "AI finds the emptiest area (sky, dark corner, top or bottom third) and places the title there.",
  },
  {
    id: "replit-overlay-2026-02-18-center",
    kind: "overlay",
    buttonLabel: "Replit Overlay #3 (Feb 18, center)",
    inUse: "Feb 18, 5:28 PM – 6:27 PM",
    model: "gpt-image-1",
    detail: "Back to centered placement, prominent title, with contrast glow or shadow.",
  },
  {
    id: "replit-overlay-2026-02-18-refined",
    kind: "overlay",
    buttonLabel: "Replit Overlay #4 (Feb 18, refined)",
    inUse: "Feb 18, 6:27 PM – 7:32 PM",
    model: "gpt-image-1",
    detail: "Centered, slightly smaller: elegant understatement, not bold dominance.",
  },
  {
    id: "replit-overlay-2026-02-18-compact",
    kind: "overlay",
    buttonLabel: "Replit Overlay #5 (Feb 18, compact)",
    inUse: "Feb 18, 7:32 PM – 8:13 PM",
    model: "gpt-image-1",
    detail: "Centered and compact, premium-hardcover sizing, 20% margin.",
  },
  {
    id: "replit-overlay-2026-02-18-engraving",
    kind: "overlay",
    buttonLabel: "Replit Overlay #6 (Feb 18, engraving)",
    inUse: "Feb 18, 8:13 PM – Feb 21, 11:26 PM",
    model: "gpt-image-1",
    detail: "Small, thin, engraved-looking lettering, 40–60 px letters.",
  },
  {
    id: "replit-overlay-2026-02-21-long-title",
    kind: "overlay",
    buttonLabel: "Replit Overlay #7 (Feb 21, long titles)",
    inUse: "Feb 21, 11:26 PM – Feb 22, 6:42 PM",
    model: "gpt-image-1",
    detail: "Engraving style plus 3–4 short lines for long titles.",
  },
  {
    id: "replit-overlay-2026-02-22-subtitle",
    kind: "overlay",
    buttonLabel: "Replit Overlay #8 (Feb 22 – Apr 14, made Enchanted Gardens)",
    inUse: "Feb 22, 6:42 PM – Apr 14, 2026",
    model: "gpt-image-1",
    detail: "Main title plus smaller subtitle. The prompt that made the March 31 Enchanted Gardens cover.",
  },
  {
    id: "replit-overlay-2026-04-14-subtitle-15",
    kind: "overlay",
    buttonLabel: "Replit Overlay #9 (Apr 14 – Jun 3, gpt-image-1.5)",
    inUse: "Apr 14 – Jun 3, 2026",
    model: "gpt-image-1.5",
    detail: "Same prompt as #8, on the newer gpt-image-1.5 model the app switched to in April.",
  },
  {
    id: "replit-embed-2026-02-17",
    kind: "embed",
    buttonLabel: "Replit Title Embed #1 (Feb 17 – Apr 14)",
    inUse: "Feb 17 – Apr 14, 2026",
    model: "gpt-image-1",
    detail: "Paints a brand-new cover with the title baked in (framed-cover prompt).",
  },
  {
    id: "replit-embed-2026-04-14",
    kind: "embed",
    buttonLabel: "Replit Title Embed #2 (Apr 14 – Jun 3, gpt-image-1.5)",
    inUse: "Apr 14 – Jun 3, 2026",
    model: "gpt-image-1.5",
    detail: "Same embed prompt as #1, on gpt-image-1.5.",
  },
];

export function findReplitTitlePrompt(id: unknown): ReplitTitlePrompt | null {
  return REPLIT_TITLE_PROMPTS.find((item) => item.id === id) || null;
}
