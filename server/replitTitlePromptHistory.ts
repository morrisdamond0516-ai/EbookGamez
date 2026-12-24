import OpenAI, { toFile } from "openai";
import fs from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { db } from "./storage";
import { draftEbooks } from "@shared/schema";
import { saveCoverFile } from "./coverStorage";
import {
  findReplitTitlePrompt,
  RETIRED_IMAGE_MODEL_REPLACEMENT,
  replitPromptConnection,
  type ReplitTitlePrompt,
  type ReplitTitlePromptId,
} from "@shared/replitTitlePromptHistory";

const openaiForHistory = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
/** Replit's built-in AI connection; only reachable when the app runs on Replit. */
const openaiReplitForHistory = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL && process.env.AI_INTEGRATIONS_OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY, baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL, maxRetries: 0 })
  : null;

const TITLE_FONTS = [
  "ornate gold serif lettering with subtle metallic sheen",
  "weathered carved stone typography with ancient texture",
  "glowing ethereal script with soft light emanating from letters",
  "elegant calligraphic brushstroke lettering",
  "bold art deco geometric typography with gold leaf accents",
  "delicate silver filigree lettering with intricate detail",
  "embossed leather-bound typography with rich shadows",
  "luminous crystal-like lettering refracting prismatic light",
  "hand-painted watercolor typography blending into the scene",
  "gothic blackletter with thorny vine embellishments",
];

const pickFont = () => TITLE_FONTS[Math.floor(Math.random() * TITLE_FONTS.length)];
const spell = (words: string[]) => words.map((w) => `"${w}"`).join(", ");

export type ReplitOverlayOptions = {
  mode?: "main-only" | "full-shrink";
  titleSizePercent?: number | string;
  customMainTitle?: string;
  customSubtitle?: string;
};

type DraftForPrompt = { title: string | null; topic: string | null };

function shortTitleBeforeFeb22(cleanTitle: string): string {
  return cleanTitle.includes(":") && cleanTitle.length > 35
    ? cleanTitle.substring(0, cleanTitle.indexOf(":")).trim()
    : cleanTitle;
}

function firstWeekPrompt(id: ReplitTitlePromptId, cleanTitle: string): { shortTitle: string; prompt: string } {
  const shortTitle = shortTitleBeforeFeb22(cleanTitle);
  const titleWords = shortTitle.split(/\s+/);
  const spelledOut = spell(titleWords);
  const selectedFont = pickFont();

  if (id === "replit-overlay-2026-02-17-first") {
    const titleLayout = titleWords.length > 4
      ? `This is a longer title - use 2-3 lines of SMALLER text, placed in the CENTER of the image (not at the top edge). Leave at least 15% blank margin at the top and bottom.`
      : titleWords.length > 2
      ? `Use 1-2 lines, placed in the CENTER of the image (not at the top edge). Leave at least 15% blank margin at the top and bottom.`
      : `Place the title in the CENTER of the image. Leave at least 15% blank margin at the top and bottom.`;
    return {
      shortTitle,
      prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a beautiful title to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is.

ADD THIS TITLE: "${shortTitle}" in ${selectedFont}. Spelled: ${spelledOut}. ${titleLayout}

The title must be artistically integrated - it should look like it was designed as part of the cover from the start. Use colors and effects that complement the existing artwork. The title should be prominent, elegant, and easy to read.

DO NOT add any other text, author names, or decorative elements. ONLY add the title "${shortTitle}".`,
    };
  }

  if (id === "replit-overlay-2026-02-18-open-space") {
    const titleLayout = titleWords.length > 4
      ? `This is a longer title - use 2-3 lines of COMPACT text. The title should occupy NO MORE than 25% of the image height. Find the area with the least visual detail (sky, dark area, gradient) and place it there.`
      : titleWords.length > 2
      ? `Use 1-2 lines of appropriately sized text. The title should occupy NO MORE than 20% of the image height. Find the area with the least visual detail and place it there.`
      : `Use a single line. The title should occupy NO MORE than 15% of the image height. Find the area with the least visual detail and place it there.`;
    return {
      shortTitle,
      prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a beautiful title to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is, pixel for pixel.

ADD THIS TITLE: "${shortTitle}" in ${selectedFont}. Spelled: ${spelledOut}.

PLACEMENT RULES (CRITICAL):
- ${titleLayout}
- The title must NOT cover the main subject or focal point of the artwork.
- Look for open sky, dark corners, gradient areas, or negative space to place the title.
- Preferred positions: top third or bottom third of the image, wherever there is more open space.
- The title should be COMPACT and elegantly sized - like a real movie poster or book cover, NOT filling the entire image.
- Use appropriate contrast: light text on dark areas, dark text on light areas, or add a subtle shadow/glow for readability.

The title must be artistically integrated - it should look like it was designed as part of the cover from the start. Use colors and effects that complement the existing artwork. The title should be prominent, elegant, and easy to read, but NOT oversized.

DO NOT add any other text, author names, or decorative elements. ONLY add the title "${shortTitle}".`,
    };
  }

  if (id === "replit-overlay-2026-02-18-center" || id === "replit-overlay-2026-02-18-refined") {
    const titleLayout = titleWords.length > 4
      ? `This is a longer title - use 2-3 lines of SMALLER text, placed in the CENTER of the image (not at the top edge). Leave at least 15% blank margin at the top and bottom.`
      : titleWords.length > 2
      ? `Use 1-2 lines, placed in the CENTER of the image (not at the top edge). Leave at least 15% blank margin at the top and bottom.`
      : `Place the title in the CENTER of the image. Leave at least 15% blank margin at the top and bottom.`;
    const closing = id === "replit-overlay-2026-02-18-center"
      ? `The title should be prominent, elegant, and easy to read.`
      : `The title should be elegant and easy to read, but keep the text slightly smaller and more refined than you normally would - think elegant understatement, not bold dominance.`;
    return {
      shortTitle,
      prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a beautiful title to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is, pixel for pixel.

TITLE: "${shortTitle}" in ${selectedFont}. Spelled: ${spelledOut}. ${titleLayout}

The title must be artistically integrated into the cover - use colors and effects that complement the existing artwork. Use appropriate contrast: light text on dark areas, or add a subtle glow/shadow for readability. ${closing}

DO NOT add any other text, author names, or decorative elements. ONLY add the title "${shortTitle}".`,
    };
  }

  if (id === "replit-overlay-2026-02-18-compact") {
    const titleLayout = titleWords.length > 4
      ? `This is a longer title - use 2-3 lines of SMALLER text, placed in the CENTER of the image (not at the top edge). Leave at least 20% blank margin at the top and bottom. Keep the title COMPACT - it should occupy no more than 20% of the total image height.`
      : titleWords.length > 2
      ? `Use 1-2 lines, placed in the CENTER of the image (not at the top edge). Leave at least 20% blank margin at the top and bottom. Keep the title COMPACT - it should occupy no more than 15% of the total image height.`
      : `Place the title in the CENTER of the image. Leave at least 20% blank margin at the top and bottom. Keep the title COMPACT - it should occupy no more than 12% of the total image height.`;
    return {
      shortTitle,
      prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a beautiful title to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is, pixel for pixel.

TITLE: "${shortTitle}" in ${selectedFont}. Spelled: ${spelledOut}. ${titleLayout}

IMPORTANT SIZE RULE: The title text must be SMALLER than you think it should be. Err on the side of too small rather than too large. Think of how a premium hardcover novel displays its title - refined, understated, never oversized. The letters should feel delicate and sophisticated, not bold or commanding.

The title must be artistically integrated into the cover - use colors and effects that complement the existing artwork. Use appropriate contrast: light text on dark areas, or add a subtle glow/shadow for readability.

DO NOT add any other text, author names, or decorative elements. ONLY add the title "${shortTitle}".`,
    };
  }

  const titleLayout = titleWords.length > 4
    ? `This is a longer title - use 2-3 lines of SMALL, THIN text, placed in the CENTER of the image. The title must occupy no more than 10-12% of the total image height. Leave at least 25% blank margin at the top and bottom.`
    : titleWords.length > 2
    ? `Use 1-2 lines, placed in the CENTER of the image. The title must occupy no more than 8-10% of the total image height. Leave at least 25% blank margin at the top and bottom.`
    : `Place the title in the CENTER of the image. The title must occupy no more than 7-8% of the total image height. Leave at least 25% blank margin at the top and bottom.`;
  return {
    shortTitle,
    prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a beautiful title to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is, pixel for pixel.

TITLE: "${shortTitle}" in ${selectedFont}. Spelled: ${spelledOut}. ${titleLayout}

CRITICAL SIZE RULE: Make the title text MUCH SMALLER than your default instinct. The title should look like subtle, elegant engraving - NOT a large headline. On a 1024x1024 image, the title letters should be roughly 40-60 pixels tall at most. Think of the tiny, refined gold lettering on a luxury leather-bound book. If in doubt, go smaller.

The title must be artistically integrated into the cover - use colors and effects that complement the existing artwork. Use appropriate contrast: light text on dark areas, or add a subtle glow/shadow for readability.

DO NOT add any other text, author names, or decorative elements. ONLY add the title "${shortTitle}".`,
  };
}

function longTitlePrompt(draft: DraftForPrompt, cleanTitle: string): { shortTitle: string; prompt: string } {
  let shortTitle = cleanTitle;
  if (cleanTitle.includes(":") && cleanTitle.length > 35) {
    shortTitle = cleanTitle.substring(0, cleanTitle.indexOf(":")).trim();
  }
  if (shortTitle.length > 60) {
    const topicText = draft.topic || "";
    if (topicText.includes(":")) {
      const mainPart = topicText.substring(0, topicText.indexOf(":")).trim();
      if (mainPart.length >= 5 && mainPart.length <= 60) {
        shortTitle = mainPart;
      }
    }
  }
  if (shortTitle.length > 60) {
    const words = shortTitle.split(/\s+/);
    let truncated = "";
    for (const w of words) {
      const next = truncated ? truncated + " " + w : w;
      if (next.length > 55) break;
      truncated = next;
    }
    shortTitle = truncated || words.slice(0, 4).join(" ");
  }

  const titleWords = shortTitle.split(/\s+/);
  const spelledOut = spell(titleWords);
  const selectedFont = pickFont();
  const titleLayout = titleWords.length > 6
    ? `This is a long title - use 3-4 lines of VERY SMALL, THIN text, placed in the CENTER of the image. The title must occupy no more than 12-15% of the total image height. Each line should be SHORT. Leave at least 20% blank margin at the top and bottom.`
    : titleWords.length > 4
    ? `This is a longer title - use 2-3 lines of SMALL, THIN text, placed in the CENTER of the image. The title must occupy no more than 10-12% of the total image height. Leave at least 25% blank margin at the top and bottom.`
    : titleWords.length > 2
    ? `Use 1-2 lines, placed in the CENTER of the image. The title must occupy no more than 8-10% of the total image height. Leave at least 25% blank margin at the top and bottom.`
    : `Place the title in the CENTER of the image. The title must occupy no more than 7-8% of the total image height. Leave at least 25% blank margin at the top and bottom.`;

  return {
    shortTitle,
    prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a beautiful title to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is, pixel for pixel.

TITLE: "${shortTitle}" in ${selectedFont}. Spelled: ${spelledOut}. ${titleLayout}

CRITICAL SIZE RULE: Make the title text MUCH SMALLER than your default instinct. The title should look like subtle, elegant engraving - NOT a large headline. On a 1024x1024 image, the title letters should be roughly 40-60 pixels tall at most. Think of the tiny, refined gold lettering on a luxury leather-bound book. If in doubt, go smaller.

The title must be artistically integrated into the cover - use colors and effects that complement the existing artwork. Use appropriate contrast: light text on dark areas, or add a subtle glow/shadow for readability.

DO NOT add any other text, author names, or decorative elements. ONLY add the title "${shortTitle}".`,
  };
}

function subtitleEraPrompt(cleanTitle: string, options: ReplitOverlayOptions): { shortTitle: string; prompt: string } {
  const { mode, customMainTitle, customSubtitle } = options;
  const rawSize = typeof options.titleSizePercent === "string" ? Number(options.titleSizePercent) : options.titleSizePercent;
  let mainTitle = cleanTitle;
  let subtitle = "";

  if (customMainTitle) {
    mainTitle = customMainTitle;
    subtitle = customSubtitle || "";
  } else if (cleanTitle.includes(":")) {
    mainTitle = cleanTitle.substring(0, cleanTitle.indexOf(":")).trim();
    subtitle = cleanTitle.substring(cleanTitle.indexOf(":") + 1).trim();
  } else if (cleanTitle.includes(" - ")) {
    mainTitle = cleanTitle.substring(0, cleanTitle.indexOf(" - ")).trim();
    subtitle = cleanTitle.substring(cleanTitle.indexOf(" - ") + 3).trim();
  } else {
    mainTitle = cleanTitle;
    subtitle = "";
  }

  if (!customMainTitle && mainTitle.length > 60) {
    const words = mainTitle.split(/\s+/);
    let truncated = "";
    for (const w of words) {
      const next = truncated ? truncated + " " + w : w;
      if (next.length > 55) break;
      truncated = next;
    }
    subtitle = words.slice(truncated.split(/\s+/).length).join(" ");
    mainTitle = truncated || words.slice(0, 4).join(" ");
  }

  const selectedFont = pickFont();
  const sizePercent = rawSize && rawSize >= 30 && rawSize <= 150 ? rawSize : 100;
  const sizeInstruction = sizePercent === 100 ? "" :
    sizePercent < 100
      ? `\n\nTITLE SIZE ADJUSTMENT: Scale all title text to ${sizePercent}% of normal size. Make the letters ${Math.round((100 - sizePercent) * 0.6)}% SMALLER than you normally would. ${sizePercent <= 50 ? "The text should be very tiny and delicate — like fine print on a luxury item." : sizePercent <= 70 ? "The text should be noticeably smaller than usual — refined and understated." : "The text should be slightly smaller than usual."}`
      : `\n\nTITLE SIZE ADJUSTMENT: Scale all title text to ${sizePercent}% of normal size. Make the letters ${Math.round((sizePercent - 100) * 0.6)}% LARGER than you normally would. ${sizePercent >= 140 ? "The title should be bold and prominent — commanding attention." : "The title should be slightly larger than usual."}`;

  if (mode === "full-shrink" && subtitle) {
    const mainWords = mainTitle.split(/\s+/);
    const subWords = subtitle.split(/\s+/);
    const mainLayout = mainWords.length > 4
      ? `Main title uses 2 lines of SMALL text in the upper-center area.`
      : `Main title on 1 line in the upper-center area.`;
    return {
      shortTitle: cleanTitle,
      prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a title and subtitle to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is, pixel for pixel.

MAIN TITLE: "${mainTitle}" in ${selectedFont}. Spelled: ${spell(mainWords)}. ${mainLayout}
SUBTITLE: "${subtitle}" in a MUCH SMALLER, thinner version of the same font style. Spelled: ${spell(subWords)}. Place it BELOW the main title with some spacing. The subtitle text should be roughly 50-60% the size of the main title text.

LAYOUT: The main title and subtitle together should occupy the CENTER of the image. The main title occupies no more than 8-10% of image height. The subtitle occupies no more than 4-5% of image height. Leave at least 20% blank margin at top and bottom.

CRITICAL SIZE RULE: Make ALL text MUCH SMALLER than your default instinct. The main title letters should be roughly 40-60 pixels tall at most. The subtitle letters should be roughly 20-35 pixels tall. Think of refined lettering on a luxury leather-bound book.

The text must be artistically integrated into the cover - use colors and effects that complement the existing artwork. Use appropriate contrast: light text on dark areas, or add a subtle glow/shadow for readability.

DO NOT add any other text, author names, or decorative elements. ONLY add the main title "${mainTitle}" and subtitle "${subtitle}".${sizeInstruction}`,
    };
  }

  const shortTitle = mainTitle;
  const titleWords = shortTitle.split(/\s+/);
  const titleLayout = titleWords.length > 6
    ? `This is a long title - use 3-4 lines of VERY SMALL, THIN text, placed in the CENTER of the image. The title must occupy no more than 12-15% of the total image height. Each line should be SHORT. Leave at least 20% blank margin at the top and bottom.`
    : titleWords.length > 4
    ? `This is a longer title - use 2-3 lines of SMALL, THIN text, placed in the CENTER of the image. The title must occupy no more than 10-12% of the total image height. Leave at least 25% blank margin at the top and bottom.`
    : titleWords.length > 2
    ? `Use 1-2 lines, placed in the CENTER of the image. The title must occupy no more than 8-10% of the total image height. Leave at least 25% blank margin at the top and bottom.`
    : `Place the title in the CENTER of the image. The title must occupy no more than 7-8% of the total image height. Leave at least 25% blank margin at the top and bottom.`;
  return {
    shortTitle,
    prompt: `You are given an existing ebook cover artwork. Your ONLY job is to add a beautiful title to it. DO NOT change, alter, redraw, or modify the artwork in any way. The background artwork must remain EXACTLY as-is, pixel for pixel.

TITLE: "${shortTitle}" in ${selectedFont}. Spelled: ${spell(titleWords)}. ${titleLayout}

CRITICAL SIZE RULE: Make the title text MUCH SMALLER than your default instinct. The title should look like subtle, elegant engraving - NOT a large headline. On a 1024x1024 image, the title letters should be roughly 40-60 pixels tall at most. Think of the tiny, refined gold lettering on a luxury leather-bound book. If in doubt, go smaller.

The title must be artistically integrated into the cover - use colors and effects that complement the existing artwork. Use appropriate contrast: light text on dark areas, or add a subtle glow/shadow for readability.

DO NOT add any other text, author names, or decorative elements. ONLY add the title "${shortTitle}".${sizeInstruction}`,
  };
}

export function buildReplitOverlayPrompt(
  entry: ReplitTitlePrompt,
  draft: DraftForPrompt,
  cleanTitle: string,
  options: ReplitOverlayOptions = {},
): { shortTitle: string; prompt: string } {
  if (entry.id === "replit-overlay-2026-02-21-long-title") return longTitlePrompt(draft, cleanTitle);
  if (entry.id === "replit-overlay-2026-02-22-subtitle" || entry.id === "replit-overlay-2026-04-14-subtitle-15") {
    return subtitleEraPrompt(cleanTitle, options);
  }
  return firstWeekPrompt(entry.id, cleanTitle);
}

export function buildReplitEmbedPrompt(
  title: string,
  modelStyleId: string,
  concept: { focalSubject: string; sceneDescription: string; colorPalette: string; atmosphere: string },
): { prompt: string; fontDesc: string } {
  const shortTitle = title.includes(":") && title.length > 35
    ? title.substring(0, title.indexOf(":")).trim()
    : title;
  const titleWords = shortTitle.split(/\s+/);
  const fontDesc = pickFont();
  const layout = titleWords.length > 4
    ? `This is a longer title - use 2-3 lines of SMALLER text, placed in the CENTER of the image (not at the top edge). Leave at least 15% blank margin at the top and bottom.`
    : titleWords.length > 2
    ? `Use 1-2 lines, placed in the CENTER of the image (not at the top edge). Leave at least 15% blank margin at the top and bottom.`
    : `Place the title in the CENTER of the image. Leave at least 15% blank margin at the top and bottom.`;
  const titleSection = `\n\nTITLE: "${shortTitle}" in ${fontDesc}. Spelled: ${spell(titleWords)}. ${layout}`;

  const stylePromptMap: Record<string, string> = {
    "cinematic-openai": `Professional ebook cover, photorealistic CGI render, cinematic movie poster quality. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Ultra-detailed, dramatic cinematic lighting, sharp focus, depth of field, volumetric light rays, professional color grading.`,
    "artistic-painterly": `Stunning painterly ebook cover with rich artistic detail. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Oil painting texture, visible brushstrokes, gallery-quality fine art composition with dramatic chiaroscuro lighting.`,
    "artistic-compact": `Artistic ebook cover. ${concept.focalSubject}. ${concept.sceneDescription}. ${concept.colorPalette}. Painterly style, elegant composition, rich detail.`,
    "vivid-atmospheric": `Atmospheric cinematic ebook cover with vivid colors. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Dramatic volumetric lighting, environmental storytelling, immersive depth, professional cinematography.`,
    "standalone-scenes": `Cinematic standalone scene for ebook cover. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Pure visual storytelling, no book design elements, raw cinematic imagery, movie still quality.`,
    "vivid-painterly-pro": `Stunning vivid painterly ebook cover with professional artistry. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Rich oil paint texture, masterful brushwork, museum-quality composition, dramatic lighting with luminous color interplay.`,
    "atmospheric-cinema": `Photorealistic cinematic ebook cover with atmospheric depth. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Ultra-high definition, movie poster quality, extreme detail in textures, professional color grading with atmospheric perspective.`,
    "experimental-239": `Cinematic ebook cover with literal title imagery. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Dramatic rim lighting, symbolic objects, photorealistic CGI quality.`,
  };
  const basePrompt = stylePromptMap[modelStyleId] ||
    `Professional ebook cover, cinematic quality. ${concept.focalSubject}. ${concept.sceneDescription}. Color palette: ${concept.colorPalette}. ${concept.atmosphere}. Ultra-detailed, dramatic lighting, sharp focus.`;

  return {
    fontDesc,
    prompt: `A framed ebook cover design displayed on a dark background. The cover artwork is INSET with a visible dark border/margin on ALL four sides.

COVER ARTWORK: ${basePrompt}
${titleSection}

COMPOSITION: The entire cover design including all artwork and title text must float INSIDE the canvas with dark padding around it. Nothing is cropped or cut off.`,
  };
}

async function loadImageBuffer(url: string): Promise<Buffer> {
  if (url.startsWith("/objstore/")) {
    const { downloadBufferFromObjStore } = await import("./objectStorage");
    const downloaded = await downloadBufferFromObjStore(url);
    if (!downloaded) throw new Error(`Cover image not found in object storage: ${url}`);
    return downloaded;
  }
  const filePath = path.join(process.cwd(), url.replace(/^\//, ""));
  if (!fs.existsSync(filePath)) throw new Error(`Cover image file not found on disk: ${filePath}`);
  return fs.readFileSync(filePath);
}

function modelMissingError(model: string, err: any): Error {
  return new Error(`The ${model} model is not available on this OpenAI account, so this history button could not run. Nothing was changed. (${String(err?.message || err).slice(0, 160)})`);
}

const isModelMissing = (err: any) =>
  err?.status === 404 || /does not exist|model_not_found/i.test(`${err?.message ?? ""} ${err?.code ?? ""}`);

const isConnectionError = (err: any) => err?.name === "APIConnectionError" || /Connection error/i.test(String(err?.message));

/**
 * Runs the call the way the original code did: original model on the original connection (Replit's AI connection
 * for Overlay #1–#8 and Embed #1). If that connection is unreachable or the model is retired (a rejected call is
 * not billed), tries the original model on the app's own key, then the model that replaced it on Dec 11, 2026.
 */
async function withOriginalOrReplacementModel<T>(
  entry: ReplitTitlePrompt,
  call: (client: OpenAI, model: string) => Promise<T>,
): Promise<{ response: T; modelUsed: string }> {
  if (replitPromptConnection(entry.id) === "replit" && openaiReplitForHistory) {
    try {
      return { response: await call(openaiReplitForHistory, entry.model), modelUsed: `${entry.model} via Replit AI connection` };
    } catch (err: any) {
      if (!isModelMissing(err) && !isConnectionError(err)) throw err;
      console.warn(`[Replit-History] Replit AI connection could not run ${entry.model} (${String(err?.message).slice(0, 120)}) — trying the app's OpenAI key`);
    }
  }
  try {
    return { response: await call(openaiForHistory, entry.model), modelUsed: entry.model };
  } catch (err: any) {
    const replacement = RETIRED_IMAGE_MODEL_REPLACEMENT[entry.model];
    if (!isModelMissing(err)) throw err;
    if (!replacement) throw modelMissingError(entry.model, err);
    console.warn(`[Replit-History] ${entry.model} is retired on this OpenAI account — sending the same prompt to its replacement ${replacement}`);
    try {
      return { response: await call(openaiForHistory, replacement), modelUsed: replacement };
    } catch (err2: any) {
      if (isModelMissing(err2)) throw modelMissingError(`${entry.model} and its replacement ${replacement}`, err2);
      throw err2;
    }
  }
}

export async function applyReplitTitlePrompt(
  draftId: number,
  promptId: unknown,
  options: ReplitOverlayOptions = {},
  helpers: {
    extractCleanTitle: (text: string) => string;
    generateVisualConcept: (title: string, genre: string, description: string) => Promise<{ focalSubject: string; sceneDescription: string; colorPalette: string; atmosphere: string }>;
  },
): Promise<{ coverUrl: string; entry: ReplitTitlePrompt; sourceImage: string | null; modelUsed: string }> {
  const entry = findReplitTitlePrompt(promptId);
  if (!entry) throw new Error("Unknown Replit history title button");

  const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, draftId));
  if (!draft) throw new Error("Draft not found");

  const existingTitle = draft.title || "";
  const sourceText = (!existingTitle || existingTitle.length < 5) ? (draft.topic || existingTitle || "Untitled") : existingTitle;
  const cleanTitle = helpers.extractCleanTitle(sourceText);
  const tag = entry.id.replace(/^replit-/, "r-");

  if (entry.kind === "embed") {
    const modelStyleId = draft.coverStyleId || "cinematic-openai";
    const concept = await helpers.generateVisualConcept(cleanTitle, draft.genre || "default", draft.topic || draft.description || "");
    const { prompt, fontDesc } = buildReplitEmbedPrompt(cleanTitle, modelStyleId, concept);
    console.log(`[Replit-History] ${entry.buttonLabel} → draft ${draftId}, model ${entry.model}, style ${modelStyleId}, font ${fontDesc}`);
    const { response, modelUsed } = await withOriginalOrReplacementModel(entry, (client, model) =>
      client.images.generate({ model, prompt, n: 1, size: "1024x1024" }));
    const data = response.data?.[0]?.b64_json;
    if (!data) throw new Error(`No image data returned from ${modelUsed}`);
    const coverUrl = await saveCoverFile(Buffer.from(data, "base64"), `ai-embed-${draftId}-${tag}-${Date.now()}.png`);
    await db.update(draftEbooks).set({ coverUrl }).where(eq(draftEbooks.id, draftId));
    return { coverUrl, entry, sourceImage: null, modelUsed };
  }

  const sourceImage = draft.backgroundUrl || draft.coverUrl;
  if (!sourceImage) throw new Error("No background or cover image found for this ebook");
  const imageBuffer = await loadImageBuffer(sourceImage);
  const { shortTitle, prompt } = buildReplitOverlayPrompt(entry, draft, cleanTitle, options);
  console.log(`[Replit-History] ${entry.buttonLabel} → draft ${draftId}, model ${entry.model}, title "${shortTitle}", from ${sourceImage}`);

  const { response, modelUsed } = await withOriginalOrReplacementModel(entry, async (client, model) => {
    const imageFile = await toFile(imageBuffer, "cover.png", { type: "image/png" });
    return client.images.edit({ model, image: imageFile, prompt, n: 1, size: "1024x1024" });
  });
  const data = response.data?.[0]?.b64_json;
  if (!data) throw new Error(`No image data returned from ${modelUsed} edit`);
  const coverUrl = await saveCoverFile(Buffer.from(data, "base64"), `ai-overlay-${draftId}-${tag}-${Date.now()}.png`);
  await db.update(draftEbooks).set({ coverUrl }).where(eq(draftEbooks.id, draftId));
  return { coverUrl, entry, sourceImage, modelUsed };
}

export type CoverTitleProvenance = {
  coverUrl: string;
  draftId: number;
  buttonLabel: string;
  kind: string;
  promptId?: string;
  model?: string;
  promptInUse?: string;
  sourceImage?: string | null;
  createdAt: string;
};

const PROVENANCE_FILE = path.join(process.cwd(), "uploads", "cover-title-provenance.json");

export function readCoverTitleProvenance(): Record<string, CoverTitleProvenance> {
  try {
    if (!fs.existsSync(PROVENANCE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(PROVENANCE_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function recordCoverTitleProvenance(item: Omit<CoverTitleProvenance, "createdAt">): void {
  const all = readCoverTitleProvenance();
  all[item.coverUrl] = { ...item, createdAt: new Date().toISOString() };
  fs.mkdirSync(path.dirname(PROVENANCE_FILE), { recursive: true });
  fs.writeFileSync(PROVENANCE_FILE, JSON.stringify(all, null, 2));
}
