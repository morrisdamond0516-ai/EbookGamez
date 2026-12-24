import fs from "fs";
import path from "path";
import OpenAI from "openai";
import sharp from "sharp";
import {
  EXEMPLAR_PLACEMENT_LESSONS,
  PLANNER_MODELS,
  buildPlanFromRaw,
  normalizeRawBoxes,
  type TitleCompositionPlan,
} from "./titleCompositionPlan";

/**
 * Overlay #18: an art director proposes several genuinely different title designs for THIS cover
 * (typeface family, placement, hierarchy, finish that interacts with the art), and the app picks one the
 * cover has not had yet. History is kept on disk so retries on the same cover keep exploring.
 */

/** Hero letter height (px on the 1024 output) a concept's own pocket must allow before trying the next concept. */
const GOOD_HERO_PX = 60;
/** Extended-title letter height Overlay #19 needs before settling on a concept. */
const GOOD_SUB_PX = 36;

export const TYPEFACE_CATEGORIES = {
  "classic-serif": "Garamond, Caslon, Baskerville, Cormorant — bookish, literary, timeless",
  "high-contrast-serif": "Didot, Bodoni, Playfair Display — glamour, romance, fashion, drama",
  "carved-capitals": "Trajan, Cinzel, engraved Roman capitals — epic, historical, mythic, monumental",
  "blackletter-gothic": "Fraktur, Textura, UnifrakturMaguntia — gothic, dystopian, dark, medieval, menacing",
  "art-deco": "Broadway, Poiret One, Limelight, geometric deco display — 1920s, glamour, noir, mystery, retro-future",
  "art-nouveau": "Arnold Böcklin, Desdemona, organic flowing display — botanical, fairy tale, whimsical, vintage",
  "formal-script": "Great Vibes, Pinyon Script, copperplate — love, elegance, poetry",
  "brush-hand-lettered": "painted brush strokes, ink calligraphy, marker lettering — energy, protest, music, personal voice",
  "geometric-sans": "Futura, Montserrat, Gotham — modern, clean, nonfiction, confident",
  "condensed-sans": "Bebas Neue, Oswald, League Gothic — thriller, action, urgency, posters",
  "techno-futuristic": "Orbitron, Eurostile, Exo, wide techno display — technology, space, future",
  "slab-woodtype": "Rockwell, Clarendon, Rye, wood type — western, frontier, vintage Americana, workshops",
  "grunge-distressed": "weathered, scratched, eroded letters — horror, survival, war, decay",
  "stencil-industrial": "stencil, signage, painted warehouse letters — industry, rebellion, military, city",
  "neon-sign": "glowing neon tube lettering, lit signage — nightlife, cyberpunk, diners, cities at night",
  "rounded-playful": "Fredoka, Baloo, bubbly rounded letters — children, humor, cozy",
} as const;
export type TypefaceCategory = keyof typeof TYPEFACE_CATEGORIES;

export type TitleDesignConcept = {
  name: string;
  category: TypefaceCategory | string;
  typeface: string;
  subtitleTypeface: string;
  treatment: string;
  interaction: string;
  colorPlan: string;
  zone: string;
  score: number;
  why: string;
  ingredients?: string;
  expresses?: string;
};

export type ConceptHistoryEntry = { at: string; name: string; category: string; typeface: string; zone: string; treatment: string; colorPlan?: string; style?: "concepts" | "signature" };

/** A title design the owner approved in Cover Review; Overlay #19 shows these to the art director as taste examples. */
export type LikedTitleDesign = { at: string; draftId: number; genre: string; name: string; category: string; typeface: string; treatment: string; colorPlan: string; zone: string };

const LIKED_FILE = path.join(process.cwd(), "uploads", "cover-title-liked-designs.json");
const LIKED_KEEP = 24;

/** Draft 275 "When the Inkwells Smoke" (Dec 21 Replace): the owner called out its blended title colors. */
const LIKED_SEED: LikedTitleDesign[] = [{
  at: "2026-12-21T20:57:52-08:00",
  draftId: 275,
  genre: "Fantasy",
  name: "Smoke-ink calligraphy",
  category: "brush-hand-lettered",
  typeface: "elegant calligraphic brushstroke script, mixed case, long flowing swashes",
  treatment: "pearl-iridescent strokes that shift through the orange, teal and violet of the colored smoke in the scene",
  colorPlan: "multi-hue blend sampled from the art's own light sources, warm cream core",
  zone: "middle, in the open air above the inkwells",
}];

/** Overlay #19 is locked to the taste it had when it made 233/234/238 (the 275 seed only); #20 learns from the saved list. */
/** The #19 covers the owner called amazing (Dec 24); built in so #20's taste survives a fresh checkout. */
const SIGNATURE_COVER_SEEDS: LikedTitleDesign[] = [
  {
    at: "2026-12-24T10:55:05.558Z",
    draftId: 238,
    genre: "Philosophy",
    name: "Celestial Gradient Calligraphy",
    category: "classic-serif",
    typeface: "Cormorant Garamond Bold Italic, title case, long custom swashes on 'Cloud' and 'Stairway'",
    treatment: "letters shimmer with a pearl-to-gold gradient, softly glowing as if catching the temple's light",
    colorPlan: "iridescent multi-hue gradient from the art palette",
    zone: "lower-middle, in the clouds below the pilgrim",
  },
  {
    at: "2026-12-24T10:57:32.934Z",
    draftId: 234,
    genre: "Religion",
    name: "Ember Script Beam",
    category: "classic-serif",
    typeface: "Cormorant Garamond Semibold Italic, mixed case with painted calligraphic alternates",
    treatment: "letters softly glowing as if lit by the golden halo, faint brushstroke texture, swashes echoing the swirls in the art",
    colorPlan: "gold-to-orange gradient pulled from the brightest light in the art",
    zone: "bottom, below the open book",
  },
  {
    at: "2026-12-24T11:00:46.104Z",
    draftId: 233,
    genre: "Business / Entrepreneurship",
    name: "Market Carved",
    category: "carved-capitals",
    typeface: "Cinzel Bold All Caps",
    treatment: "deeply embossed lettering on a hanging carved shop sign, edges catching streetlamp orange",
    colorPlan: "lamp gold #8F7648 with a faint teal-blue shadow",
    zone: "upper-middle, as a hanging sign over the market street",
  },
];

export function readLikedTitleDesigns(options: { seedOnly?: boolean } = {}): LikedTitleDesign[] {
  if (options.seedOnly) return [...LIKED_SEED];
  let saved: LikedTitleDesign[] = [];
  try {
    const data = JSON.parse(fs.readFileSync(LIKED_FILE, "utf8"));
    if (Array.isArray(data)) saved = data;
  } catch {
    saved = [];
  }
  const seeds = [...SIGNATURE_COVER_SEEDS, ...LIKED_SEED].filter((s) => !saved.some((l) => l.draftId === s.draftId && l.name === s.name));
  return [...saved, ...seeds];
}

/** Save the design behind this cover's latest #18/#19 title as one the owner liked. */
export function recordLikedTitleDesign(draftId: number, genre: string): boolean {
  const latest = readConceptHistory(draftId)[0];
  if (!latest) return false;
  let saved: LikedTitleDesign[] = [];
  try {
    const data = JSON.parse(fs.readFileSync(LIKED_FILE, "utf8"));
    if (Array.isArray(data)) saved = data;
  } catch {
    saved = [];
  }
  const entry: LikedTitleDesign = {
    at: new Date().toISOString(),
    draftId,
    genre,
    name: latest.name,
    category: latest.category,
    typeface: latest.typeface,
    treatment: latest.treatment,
    colorPlan: latest.colorPlan || "",
    zone: latest.zone,
  };
  saved = [entry, ...saved.filter((l) => !(l.draftId === draftId && l.name === entry.name))].slice(0, LIKED_KEEP);
  fs.mkdirSync(path.dirname(LIKED_FILE), { recursive: true });
  fs.writeFileSync(LIKED_FILE, JSON.stringify(saved, null, 2));
  return true;
}

/**
 * What Overlay #19 gives the art director on top of #18's inputs. Overlay #20 adds the book's concept/outline
 * (`book`) and keeps every title line on one centered axis (`centered`).
 */
export type SignatureInputs = { library: string; liked: LikedTitleDesign[]; palette: string; book?: string; centered?: boolean };

const HISTORY_FILE = path.join(process.cwd(), "uploads", "cover-title-design-history.json");
const HISTORY_KEEP = 8;

const visionClient = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.OPENAI_API_KEY ? undefined : process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
  maxRetries: 1,
});

export function readConceptHistory(draftId: number): ConceptHistoryEntry[] {
  try {
    const data = JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
    return Array.isArray(data?.[String(draftId)]) ? data[String(draftId)] : [];
  } catch {
    return [];
  }
}

/** The latest signature designs made for OTHER covers, so one book's style doesn't become every book's style. */
function recentSignatureDesigns(draftId: number, count = 3): ConceptHistoryEntry[] {
  try {
    const data: Record<string, ConceptHistoryEntry[]> = JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8")) || {};
    return Object.entries(data)
      .filter(([id]) => id !== String(draftId))
      .flatMap(([, entries]) => (Array.isArray(entries) ? entries : []))
      .filter((e) => e.style === "signature")
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .slice(0, count);
  } catch {
    return [];
  }
}

function writeConceptHistory(draftId: number, entry: ConceptHistoryEntry): void {
  let data: Record<string, ConceptHistoryEntry[]> = {};
  try {
    data = JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8")) || {};
  } catch {
    data = {};
  }
  data[String(draftId)] = [entry, ...(data[String(draftId)] || [])].slice(0, HISTORY_KEEP);
  fs.mkdirSync(path.dirname(HISTORY_FILE), { recursive: true });
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(data, null, 2));
}

function zoneFamily(zone: string): string {
  const z = zone.toLowerCase();
  if (z.includes("left")) return "left";
  if (z.includes("right")) return "right";
  if (z.includes("top") || z.includes("upper")) return "upper";
  if (z.includes("bottom") || z.includes("lower")) return "lower";
  return "middle";
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3));
}

/** Rank concepts so the cover keeps getting something new: penalize repeats of recent typefaces, placements and finishes. */
export function rankConcepts(concepts: TitleDesignConcept[], history: ConceptHistoryEntry[], random = Math.random, otherCovers: ConceptHistoryEntry[] = []): number[] {
  const last = history[0];
  const recent = history.slice(0, 3);
  const scored = concepts.map((c, i) => {
    let score = c.score;
    score -= 2 * otherCovers.filter((h) => h.category === c.category).length;
    if (last && c.category === last.category) score -= 5;
    else if (recent.some((h) => h.category === c.category)) score -= 2;
    if (history.some((h) => h.typeface && c.typeface && h.typeface.toLowerCase().split(/\s+/)[0] === c.typeface.toLowerCase().split(/\s+/)[0])) score -= 3;
    if (last && zoneFamily(c.zone) === zoneFamily(last.zone)) score -= 3;
    if (last) {
      const lastWords = words(last.treatment);
      const overlap = [...words(c.treatment)].filter((w) => lastWords.has(w)).length;
      if (overlap >= 2) score -= 2;
    }
    return { i, score: score + random() * 0.9 };
  });
  return scored.sort((a, b) => b.score - a.score).map((s) => s.i);
}

async function askArtDirector(options: {
  imageBuffer: Buffer;
  mainTitle: string;
  subtitle: string;
  genre: string;
  description: string;
  titledCover: boolean;
  history: ConceptHistoryEntry[];
  signature?: SignatureInputs;
}): Promise<any> {
  const { mainTitle, subtitle, genre, description, titledCover, history, signature } = options;
  const categories = Object.entries(TYPEFACE_CATEGORIES).map(([id, text]) => `- ${id}: ${text}`).join("\n");
  const historyText = history.length
    ? `THIS COVER ALREADY RECEIVED (do not repeat these typefaces, categories, placements or finishes):\n${history.slice(0, 5).map((h) => `- ${h.name}: ${h.typeface} (${h.category}), ${h.zone}, ${h.treatment}`).join("\n")}`
    : "";
  const conceptRules = signature
    ? `STYLE LIBRARY (everything this studio has tried and liked):
TYPEFACE FAMILIES:
${categories}

${signature.library}

ART PALETTE (measured from this cover's pixels, largest share first):
${signature.palette}
${signature.liked.length ? `
OWNER'S TASTE — title designs the owner approved on other covers. Learn what they value (for example: lettering with personality, colors blended from the art's own light, titles that feel painted into the scene). Do not copy them; let them inform your judgment:
${signature.liked.slice(0, 8).map((l) => `- ${l.genre}: "${l.name}" — ${l.typeface}; ${l.treatment}; color: ${l.colorPlan}; ${l.zone}`).join("\n")}
` : ""}
CREATE YOUR OWN SIGNATURE STYLE FOR THIS COVER. The library above is a box of ingredients, not a menu. Propose exactly 4 signature title designs. Each one:
- Blends at least two ingredients (a typeface family + an expressive lettering style, a layout, a color approach, a finish) and then adapts them to THIS art until the result is a style of its own that only belongs on this cover. List the ingredients you blended.
- Takes its colors from the ART PALETTE and the scene's light. It may blend several of the art's hues through the letters (iridescent, gradient, multi-hue ink echoing colored light), use one accent word, or stay in one tone — whatever is most beautiful here. Value contrast must still make it read at thumbnail size.
- Has a finish that INTERACTS with the art (lit by a light in the scene, carved into a surface, made of a material from the picture, woven behind or in front of an element).
The 4 designs must differ from each other in lettering family, finish, and placement (at least 3 different zones, each a real pocket the painting creates), and in word hierarchy. Do not default to the genre cliché, and do not fall back to a plain bold sans or plain serif with a drop shadow.
${signature.book ? `
THE BOOK (read it before designing — the title must express this book, not just decorate the picture):
${signature.book}
- For each design, name the book's central idea, symbol or emotional promise that the lettering expresses, and let it shape the letterforms, finish and hierarchy (which words are big). The art shows the world; the lettering should carry the book's meaning.
` : ""}${signature.centered ? `- TITLE AXIS: every title line, including opening small words like "The", "On the" or "When", is centered on one shared axis. The beginning of the title is never pushed off to the left side, never left-aligned, and never staggered so it starts left of the hero words.
` : ""}${subtitle ? `- EXTENDED TITLE PLACEMENT — vary it, but follow how real books are read. Good options: beneath the main title in the same block; or main title in an upper or middle pocket with the extended title lower on the cover (layout "split", framing the subject between them); or main title low with the extended title tucked right under it near the bottom. Always: the extended title comes AFTER the main title (lower on the cover), never above the main title, and never at the top of the book. It stays readable (about half the height of the big words, on 1-3 lines), never a thin caption.` : ""}`
    : `TYPEFACE CATEGORIES:
${categories}

Propose exactly 4 title design concepts that a top designer would genuinely consider for THIS art. They must be truly different from each other:
- 4 DIFFERENT typeface categories. Do not default to the genre cliché (for example, not every science-fiction cover needs a techno font). At least one concept should be unexpected but perfect for the art's mood, the way a blackletter title can make a dystopian city feel menacing.
- At least 3 different placements (zones of the art), each in a real pocket the painting creates.
- Different word hierarchy (which words are big, which are small, how lines break).
- A finish that INTERACTS with the art: letters lit by a light source in the scene, carved into a surface, cast in a material from the picture, glowing with the scene's neon, weathered by its atmosphere, woven behind or in front of an element, etc.`;
  const prompt = `You are the art director of a bestselling book-cover studio. Study this cover art closely, then design the title.
Book: "${mainTitle}"${subtitle ? ` — extended title: "${subtitle}"` : ""}. Genre: ${genre || "general"}.${description ? `\nAbout the book: ${description.slice(0, 300)}` : ""}
${titledCover ? "The image currently shows old title lettering that will be erased. Plan as if it were gone, and make every concept clearly DIFFERENT from that old lettering's style and placement.\n" : ""}${historyText}

FIRST study the art: its medium (oil paint, photo, digital, watercolor, woodcut...), era and world, light sources and their color, textures and materials (stone, neon, paper, metal, fabric, foliage), the mood, and the story it tells.

${EXEMPLAR_PLACEMENT_LESSONS}

${conceptRules}

Coordinates are PERCENT of the full image (x from left, y from top, w width, h height).
Also give: artPanel (the painted cover only, excluding any picture frame, mat or wall) and avoid (faces, eyes, key hands, the one main focal object; kind "face", "key-object" or "glow" — titles MAY sit over glows).

Respond with ONLY JSON:
{"artPanel":{"x":0,"y":0,"w":100,"h":100},
"artStudy":{"medium":"","lightSources":"","materials":"","mood":""},
"avoid":[{"label":"","kind":"face","x":0,"y":0,"w":0,"h":0}],
"concepts":[{"name":"short evocative name","category":"${signature ? "the closest typeface family id" : "one category id"}",${signature ? `"ingredients":"which library ingredients you blended",` : ""}${signature?.book ? `"expresses":"the book idea this lettering expresses",` : ""}"typeface":"specific typeface + weight + case","subtitleTypeface":"pairing + weight + case","treatment":"the finish (material, light, texture, depth)","interaction":"how the letters interact with this art","colorPlan":"title color name #hex from the art, accent word + color, shadow/outline color","pocket":{"zone":"","x":0,"y":0,"w":0,"h":0,"behind":""},"layout":"single or split","subtitlePocket":null,"titleLines":[{"text":"","role":"hero or small"}],"subtitleLines":[{"text":"","role":"sub"}],"align":"center","score":1,"why":""}]}
Rules: titleLines use every word of the main title exactly once, in order; subtitleLines do the same for the extended title (empty array if none). subtitlePocket is a box {x,y,w,h} only when layout is "split". Score each concept 1-10 for how beautiful and fitting it would be on THIS cover.`;
  const imageUrl = `data:image/png;base64,${options.imageBuffer.toString("base64")}`;
  let lastError = "";
  for (const model of PLANNER_MODELS) {
    try {
      const response = await visionClient.chat.completions.create({
        model,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: imageUrl, detail: "high" } }] }],
        max_tokens: 2600,
        temperature: 0.9,
        response_format: { type: "json_object" },
      });
      const message = response.choices[0]?.message;
      if (message?.refusal || !message?.content) {
        lastError = `${model} refused: ${message?.refusal || "empty reply"}`;
        continue;
      }
      const parsed = JSON.parse(message.content);
      if (Array.isArray(parsed?.concepts) && parsed.concepts.length) return parsed;
      lastError = `${model}: no concepts in reply`;
    } catch (error: any) {
      lastError = `${model}: ${error?.status || ""} ${error?.message || error}`;
    }
  }
  throw new Error(lastError || "no art director model answered");
}

export type ChosenTitleDesign = { concept: TitleDesignConcept; plan: TitleCompositionPlan; artStudy: { medium: string; lightSources: string; materials: string; mood: string }; alternatives: string[] };

export async function chooseTitleDesign(options: {
  draftId: number;
  imageBuffer: Buffer;
  mainTitle: string;
  subtitle: string;
  genre: string;
  description: string;
  titledCover: boolean;
  signature?: SignatureInputs;
}): Promise<ChosenTitleDesign> {
  const history = readConceptHistory(options.draftId);
  const raw = await askArtDirector({ ...options, history });
  const meta = await sharp(options.imageBuffer).metadata();
  const width = meta.width || 1024;
  const height = meta.height || 1024;
  const rawConcepts: any[] = raw.concepts.slice(0, 6);
  const pockets = rawConcepts.map((c) => ({ ...(c?.pocket || {}), score: Number(c?.score) || 5, why: String(c?.name || ""), behind: String(c?.pocket?.behind || "") }));
  normalizeRawBoxes({ artPanel: raw.artPanel, avoid: raw.avoid, pockets }, width, height);
  for (const c of rawConcepts) if (c?.subtitlePocket) normalizeRawBoxes({ pockets: [c.subtitlePocket] }, width, height);

  const concepts: TitleDesignConcept[] = rawConcepts.map((c, i) => ({
    name: String(c?.name || `Concept ${i + 1}`),
    category: String(c?.category || "classic-serif"),
    typeface: String(c?.typeface || ""),
    subtitleTypeface: String(c?.subtitleTypeface || ""),
    treatment: String(c?.treatment || ""),
    interaction: String(c?.interaction || ""),
    colorPlan: String(c?.colorPlan || ""),
    zone: String(c?.pocket?.zone || ""),
    score: Number(c?.score) || 5,
    why: String(c?.why || ""),
    ...(c?.ingredients ? { ingredients: String(c.ingredients) } : {}),
    ...(c?.expresses ? { expresses: String(c.expresses) } : {}),
  }));
  const order = rankConcepts(concepts, history, Math.random, options.signature ? recentSignatureDesigns(options.draftId) : []);

  // Each concept is planned only in its own pocket, so its finish always matches where the title lands.
  const planConcept = (i: number) => {
    const c = rawConcepts[i];
    const planPockets = [pockets[i]];
    const split = c?.layout === "split" && c?.subtitlePocket;
    if (split) planPockets.push({ ...c.subtitlePocket, score: 0, why: "extended title pocket", behind: "" });
    return buildPlanFromRaw({
      draftId: options.draftId,
      imageBuffer: options.imageBuffer,
      mainTitle: options.mainTitle,
      subtitle: options.subtitle,
      keepChoice: true,
      strongSubtitle: Boolean(options.signature),
      raw: {
        artPanel: raw.artPanel,
        avoid: raw.avoid,
        pockets: planPockets,
        choice: 0,
        layout: split ? "split" : "single",
        subtitlePocket: split ? 1 : null,
        titleLines: c?.titleLines,
        subtitleLines: c?.subtitleLines,
        align: options.signature?.centered ? "center" : c?.align,
        reasoning: concepts[i].why,
      },
    });
  };
  const heroPx = (p: TitleCompositionPlan) => Math.max(0, ...p.linePx.filter((_, i) => p.titleLines[i]?.role !== "small"));
  // 1 or more means readable: big words at GOOD_HERO_PX, and (for #19) the extended title at GOOD_SUB_PX.
  const fit = (p: TitleCompositionPlan) => {
    if (p.pocket.startsWith("fallback")) return -1;
    const hero = heroPx(p) / GOOD_HERO_PX;
    const sub = options.signature && p.subtitleLinePx.length ? Math.min(...p.subtitleLinePx) / GOOD_SUB_PX : 1;
    return Math.min(hero, sub);
  };
  let pick = order[0];
  let plan = await planConcept(pick);
  for (const i of order.slice(1)) {
    if (fit(plan) >= 1) break;
    const next = await planConcept(i);
    if (fit(next) > fit(plan)) {
      pick = i;
      plan = next;
    }
  }
  const concept = concepts[pick];

  writeConceptHistory(options.draftId, {
    at: new Date().toISOString(),
    name: concept.name,
    category: concept.category,
    typeface: concept.typeface,
    zone: plan.zone,
    treatment: concept.treatment,
    colorPlan: concept.colorPlan,
    style: options.signature ? "signature" : "concepts",
  });
  const artStudy = {
    medium: String(raw?.artStudy?.medium || ""),
    lightSources: String(raw?.artStudy?.lightSources || ""),
    materials: String(raw?.artStudy?.materials || ""),
    mood: String(raw?.artStudy?.mood || ""),
  };
  const alternatives = order.slice(1).map((i) => `${concepts[i].name} (${concepts[i].typeface}, ${concepts[i].zone})`);
  return { concept, plan, artStudy, alternatives };
}

export function formatConceptBrief(design: ChosenTitleDesign): string {
  const { concept, artStudy, plan } = design;
  const lineCount = plan.titleLines.length + (plan.subtitleBox ? 0 : plan.subtitleLines.length);
  return `TITLE DESIGN CONCEPT — "${concept.name}" (chosen by the art director for THIS cover):
- The art: ${[artStudy.medium, artStudy.lightSources && `light from ${artStudy.lightSources}`, artStudy.materials && `materials: ${artStudy.materials}`, artStudy.mood && `mood: ${artStudy.mood}`].filter(Boolean).join("; ")}.
- Title lettering: ${concept.typeface} (${concept.category.replace(/-/g, " ")}). Extended title lettering: ${concept.subtitleTypeface || "a quieter companion of the same family"}.
- Finish: ${concept.treatment}.
- How the letters live in the art: ${concept.interaction}.
- Color: ${concept.colorPlan}.
- Why it fits: ${concept.why}
- Render this concept faithfully: the letter shapes must clearly show the ${concept.category.replace(/-/g, " ")} style, not a generic bold sans or a generic serif.
- The title block has exactly the lines listed in the TITLE COMPOSITION PLAN (${lineCount} line${lineCount === 1 ? "" : "s"}${plan.subtitleBox ? " in the main box, plus the extended title in its own box" : ""}). Do not merge lines or re-break them.`;
}

const spell = (text: string) => text.split(/\s+/).filter(Boolean).map((w) => `"${w}"`).join(", ");

/**
 * Overlay #19's whole image prompt. Deliberately short: the signature design and the composition plan, a few
 * hard limits, and creative freedom for everything else (no #14 base rules stacked underneath).
 */
export function buildSignatureTitlePrompt(options: {
  mainTitle: string;
  subtitle: string;
  titledCover: boolean;
  design: ChosenTitleDesign;
  compositionBrief: string;
  centered?: boolean;
}): string {
  const { mainTitle, subtitle, titledCover, design, compositionBrief, centered } = options;
  const { concept, artStudy } = design;
  const removeOld = titledCover
    ? `\nFIRST: completely remove ALL of the old title lettering wherever it appears (including any word on a sign or banner). Repaint those areas so the scenery, texture, light and colors continue naturally, as if the lettering was never there. Do not reuse the old lettering's style or position.\n`
    : "";
  return `You are given an existing ebook cover artwork. Add the book's title as if a top cover designer hand-made it for THIS painting. Do not change the artwork anywhere except where the title goes.
${removeOld}
TITLE TEXT (spell exactly; every letter correct and legible):
- Main title: "${mainTitle}". Spelled: ${spell(mainTitle)}.${subtitle ? `\n- Extended title: "${subtitle}". Spelled: ${spell(subtitle)}.` : ""}

SIGNATURE TITLE DESIGN — "${concept.name}" (created by the art director for this cover${concept.ingredients ? `, blending ${concept.ingredients}` : ""}):
- The art: ${[artStudy.medium, artStudy.lightSources && `light from ${artStudy.lightSources}`, artStudy.materials && `materials: ${artStudy.materials}`, artStudy.mood && `mood: ${artStudy.mood}`].filter(Boolean).join("; ")}.
- Title lettering: ${concept.typeface}. Extended title lettering: ${concept.subtitleTypeface || "a quieter companion of the same lettering"}.
- Finish: ${concept.treatment}.
- How the letters live in the art: ${concept.interaction}.
- Color: ${concept.colorPlan}.
- Why it fits: ${concept.why}${concept.expresses ? `\n- The book idea this lettering expresses: ${concept.expresses}. Let that meaning show in the letterforms and finish.` : ""}

${compositionBrief}

HARD LIMITS (the only fixed rules):
- Every letter, swash, glow and shadow stays inside the safe area and the planned box. Nothing touches the cover edges or a picture frame.
- Never cover the faces or items named in the plan.
- The title reads clearly at small storefront thumbnail size.${subtitle ? `\n- The extended title goes exactly where the plan puts it, at the size given (about half the height of the big words). It is always below the main title: never above it and never at the top of the cover. Never shrink it into a thin caption.` : ""}
- No other text: no author name, tagline or captions.${centered ? `\n- Every title line, including the opening small words, is centered on one shared axis. The beginning of the title is never pushed off to the left side or left-aligned.` : ""}

CREATIVE FREEDOM: everything else is yours. Letter shapes, ligatures, swashes, color blends, gradients, iridescence, texture, light and depth should all serve this signature design. Commit to it fully so this title looks like nothing else on the shelf. Do not fall back to a generic bold sans or a plain serif with a drop shadow.`;
}
