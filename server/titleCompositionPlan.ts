import OpenAI from "openai";
import sharp from "sharp";
import { detectDarkFrame } from "./coverFrameScan";

/**
 * Overlay #17 composition planner. Lessons from the exemplar covers (drafts 679, 652, 657, 655, 628, 623,
 * 622, 415, 411, 403, 267, 402, 261, 196, 145, 73, 66, 65, 49, 41, 40, 106): the title sits in a pocket the
 * painting itself creates (a gap in trees, sky beside a tower, the curve of a film strip, dark ground in front
 * of the subject), often in the middle or lower half, in a narrow centered block with wide side margins.
 */

/** Percent of the full image. */
export type PctBox = { x: number; y: number; w: number; h: number };
/** "sub-strong": an extended title set larger so it stays readable next to big hero words (Overlay #19). */
export type TitleLineRole = "hero" | "small" | "sub" | "sub-strong";
export type TitleLine = { text: string; role: TitleLineRole };
export type TitleCompositionPlan = {
  source: "vision" | "fallback";
  panel: PctBox;
  safe: PctBox;
  zone: string;
  pocket: string;
  behind: string;
  avoid: string;
  align: "center" | "left" | "right";
  titleBox: PctBox;
  subtitleBox: PctBox | null;
  titleLines: TitleLine[];
  subtitleLines: TitleLine[];
  linePx: number[];
  subtitleLinePx: number[];
  reasoning: string;
};

const OUTPUT_PX = 1024;
const SIDE_MARGIN = 0.12;
const MAX_BLOCK_WIDTH = 0.64;
const MIN_BLOCK_WIDTH = 0.4;
const GLYPH_WIDTH = 0.68;
const LINE_GAP = 1.18;
const ROLE_SCALE: Record<TitleLineRole, number> = { hero: 1, small: 0.5, sub: 0.46, "sub-strong": 0.56 };
const SMALL_WORDS = new Set(["the", "a", "an", "of", "and", "to", "in", "for", "with", "on", "at", "from", "by", "your", "or", "&", "is", "into", "how", "who", "that"]);

const visionClient = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.OPENAI_API_KEY ? undefined : process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
  maxRetries: 1,
});

const lastZoneByDraft = new Map<number, string>();

export const EXEMPLAR_PLACEMENT_LESSONS = `HOW THE BEST COVERS IN THIS CATALOG PLACE TITLES (studied from 22 exemplar covers):
- The title sits in a POCKET the painting creates, not in a default top band: the gap between trees (66, 65), the sky beside a tower (106), the curve of a film strip (145), the sky between two buildings (49), the channel between a house and distant figures (73), a lit shop window (415), dark ground or a path in front of the subject (41, 40, 261, 402).
- Only about a quarter of them put the title at the top. Most sit in the middle or lower half, or in a side column beside a subject that stands to one side.
- A title may sit IN FRONT OF a non-critical part of the subject (a lighthouse body, a house porch, a building front, a torso, a bridge) with a soft glow or shadow separating it. It never covers a face, eyes, hands doing something important, or the brightest focal glow.
- The title block is narrow: about 45-64% of the art's width, centered in its pocket, with wide empty margins on both sides. Long titles stack into more short lines instead of getting wider.
- Words have hierarchy: hero words large; small words (The, of, to, and the) much smaller on their own line or tucked beside a hero word; the extended title in smaller letters or small caps beneath, or in a second pocket lower on the cover (main title above the subject, extended title below it, as on 679 and 267). The extended title is never above the main title and never at the top of the book.`;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function num(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function readBox(raw: any, fallback: PctBox): PctBox {
  if (!raw || typeof raw !== "object") return fallback;
  return { x: num(raw.x, fallback.x), y: num(raw.y, fallback.y), w: num(raw.w, fallback.w), h: num(raw.h, fallback.h) };
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s'’&-]/gu, " ").split(/\s+/).filter(Boolean);
}

/** Lines must spell the title exactly, in order. */
function linesMatch(lines: TitleLine[], text: string): boolean {
  return wordsOf(lines.map((l) => l.text).join(" ")).join(" ") === wordsOf(text).join(" ");
}

/** Break a title into short lines, keeping small words with the word they belong to, and mark small-word lines. */
export function breakTitleLines(text: string, maxChars = 13, role: TitleLineRole = "hero"): TitleLine[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: TitleLine[] = [];
  let current: string[] = [];
  const flush = () => {
    if (!current.length) return;
    const lineText = current.join(" ");
    const allSmall = current.every(small);
    lines.push({ text: lineText, role: role === "hero" && allSmall ? "small" : role });
    current = [];
  };
  const small = (w: string) => SMALL_WORDS.has(w.toLowerCase().replace(/[^a-z&]/g, ""));
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const withWord = [...current, word].join(" ");
    const withFollowing = i + 1 < words.length ? `${withWord} ${words[i + 1]}` : withWord;
    if (current.length && withWord.length > maxChars) flush();
    else if (current.length && small(word) && withFollowing.length > maxChars) flush();
    current.push(word);
    if (role === "hero" && i === 0 && small(word) && words.length > 2) flush();
  }
  flush();
  return lines;
}

/** An extended title on 1-3 balanced lines (never one long thin strip), so it can be set large. */
export function breakStrongSubtitle(subtitle: string): TitleLine[] {
  if (subtitle.length <= 22) return [{ text: subtitle.trim(), role: "sub-strong" }];
  for (let maxChars = Math.max(14, Math.ceil(subtitle.length / 3)); maxChars <= subtitle.length; maxChars++) {
    const lines = breakTitleLines(subtitle, maxChars, "sub-strong");
    if (lines.length <= 3) return lines;
  }
  return [{ text: subtitle.trim(), role: "sub-strong" }];
}

/** Letter heights (px on a 1024 cover) so the longest line fits the box width and all lines fit its height. */
export function fitLinePx(lines: TitleLine[], box: PctBox, maxHeroPx = 150): number[] {
  if (!lines.length) return [];
  const boxW = (box.w / 100) * OUTPUT_PX;
  const boxH = (box.h / 100) * OUTPUT_PX;
  let base = maxHeroPx;
  for (const line of lines) {
    const fit = boxW / (Math.max(1, line.text.length) * GLYPH_WIDTH * ROLE_SCALE[line.role]);
    base = Math.min(base, fit);
  }
  const totalH = lines.reduce((s, l) => s + base * ROLE_SCALE[l.role] * LINE_GAP, 0);
  if (totalH > boxH) base *= boxH / totalH;
  return lines.map((l) => Math.max(14, Math.floor(base * ROLE_SCALE[l.role])));
}

const MIN_HERO_PX = 68;
const MIN_SUB_PX = 30;
const MIN_STRONG_SUB_PX = 36;

function widthLimitedBase(lines: TitleLine[], box: PctBox, maxPx: number): number {
  const boxW = (box.w / 100) * OUTPUT_PX;
  return lines.reduce((base, l) => Math.min(base, boxW / (Math.max(1, l.text.length) * GLYPH_WIDTH * ROLE_SCALE[l.role])), maxPx);
}

function leadPx(lines: TitleLine[], px: number[]): number {
  const hero = px.filter((_, i) => lines[i].role === "hero");
  return hero.length ? Math.max(...hero) : Math.max(0, ...px);
}

/** Grow a box taller (then wider), and re-break long title lines, before letting letters fall below thumbnail size. */
export function sizeBlock(
  titleLines: TitleLine[],
  subLines: TitleLine[],
  mainTitle: string,
  start: PctBox,
  safe: PctBox,
  panel: PctBox,
  maxH: number,
  minLeadPx = MIN_HERO_PX,
  maxLeadPx = 150,
  searchBreaks = false,
): { box: PctBox; titleLines: TitleLine[]; px: number[] } {
  let box = start;
  let lines = titleLines;
  const all = () => [...lines, ...subLines];
  const grow = () => {
    const base = widthLimitedBase(all(), box, maxLeadPx);
    const needH = (all().reduce((s, l) => s + base * ROLE_SCALE[l.role] * LINE_GAP, 0) / OUTPUT_PX) * 100;
    if (needH > box.h) box = fitInto({ ...box, y: box.y - (needH - box.h) / 2, h: needH }, safe, panel.w, box.h, maxH);
  };
  let px = fitLinePx(all(), box, maxLeadPx);
  if (leadPx(all(), px) < minLeadPx) {
    grow();
    px = fitLinePx(all(), box, maxLeadPx);
  }
  if (leadPx(all(), px) < minLeadPx) {
    const maxW = panel.w * MAX_BLOCK_WIDTH;
    box = fitInto({ ...box, x: box.x + box.w / 2 - maxW / 2, w: maxW }, safe, panel.w, box.h, maxH);
    grow();
    px = fitLinePx(all(), box, maxLeadPx);
  }
  if (leadPx(all(), px) < minLeadPx && mainTitle && lines.length && searchBreaks) {
    const widened = box;
    let best = { box, lines, px, lead: leadPx(all(), px) };
    for (let maxChars = 6; maxChars <= 22; maxChars++) {
      lines = breakTitleLines(mainTitle, maxChars);
      box = widened;
      grow();
      const tryPx = fitLinePx(all(), box, maxLeadPx);
      const lead = leadPx(all(), tryPx);
      if (lead > best.lead) best = { box, lines, px: tryPx, lead };
    }
    return { box: best.box, titleLines: best.lines, px: best.px };
  }
  if (leadPx(all(), px) < minLeadPx && mainTitle && lines.length) {
    const maxChars = Math.max(6, Math.floor(((box.w / 100) * OUTPUT_PX) / (minLeadPx * GLYPH_WIDTH)));
    lines = breakTitleLines(mainTitle, maxChars);
    grow();
    px = fitLinePx(all(), box, maxLeadPx);
  }
  return { box, titleLines: lines, px };
}

/**
 * The vertical strip of the safe area around a pocket that no face or focal object crosses (checked across the
 * widest the title block may get). Null when that strip is too short to hold a title.
 */
export function freeLane(pocket: PctBox, avoidBoxes: PctBox[], safe: PctBox, panel: PctBox): PctBox | null {
  const usable = freeLanes(pocket.x + pocket.w / 2, avoidBoxes, safe, panel);
  if (!usable.length) return null;
  const pTop = pocket.y;
  const pBottom = pocket.y + pocket.h;
  const overlap = (lane: PctBox) => Math.max(0, Math.min(lane.y + lane.h, pBottom) - Math.max(lane.y, pTop));
  return usable.sort((a, b) => overlap(b) - overlap(a) || b.h - a.h)[0];
}

/**
 * Like freeLane, but also tries narrower blocks (down to MIN_BLOCK_WIDTH) so a pocket beside the subject can hold
 * the title without the block reaching across it. Lanes are as wide as the block they were checked for.
 */
export function freeSideLane(pocket: PctBox, avoidBoxes: PctBox[], safe: PctBox, panel: PctBox): PctBox | null {
  const pTop = pocket.y;
  const pBottom = pocket.y + pocket.h;
  let best: { lane: PctBox; score: number } | null = null;
  for (const share of [MAX_BLOCK_WIDTH, 0.52, MIN_BLOCK_WIDTH]) {
    const width = Math.min(panel.w * share, safe.w);
    for (const lane of freeLanes(pocket.x + pocket.w / 2, avoidBoxes, safe, panel, width)) {
      const overlap = Math.max(0, Math.min(lane.y + lane.h, pBottom) - Math.max(lane.y, pTop));
      const score = overlap * width;
      if (overlap > 0 && (!best || score > best.score)) best = { lane, score };
    }
  }
  return best?.lane ?? freeLane(pocket, avoidBoxes, safe, panel);
}

/** Every clear vertical strip (at least 8% tall) for a title block centered near centerX. */
export function freeLanes(centerX: number, avoidBoxes: PctBox[], safe: PctBox, panel: PctBox, blockWidth?: number): PctBox[] {
  const half = (blockWidth ?? panel.w * MAX_BLOCK_WIDTH) / 2;
  const cx = clamp(centerX, safe.x + half, safe.x + safe.w - half);
  const x0 = cx - half;
  const x1 = cx + half;
  const pad = 1.5;
  const blocked = avoidBoxes
    .filter((a) => a.x < x1 && a.x + a.w > x0)
    .map((a) => [a.y - pad, a.y + a.h + pad] as const)
    .sort((a, b) => a[0] - b[0]);
  const spans: [number, number][] = [];
  let cursor = safe.y;
  for (const [top, bottom] of blocked) {
    if (top > cursor) spans.push([cursor, Math.min(top, safe.y + safe.h)]);
    cursor = Math.max(cursor, bottom);
  }
  if (cursor < safe.y + safe.h) spans.push([cursor, safe.y + safe.h]);
  const laneX = blockWidth === undefined ? safe.x : x0;
  const laneW = blockWidth === undefined ? safe.w : x1 - x0;
  return spans.filter(([a, b]) => b - a >= 8).map(([a, b]) => ({ x: laneX, y: a, w: laneW, h: b - a }));
}

function fitInto(box: PctBox, safe: PctBox, panelW: number, minH: number, maxH: number): PctBox {
  let w = clamp(box.w, panelW * MIN_BLOCK_WIDTH, Math.min(panelW * MAX_BLOCK_WIDTH, safe.w));
  let h = clamp(box.h, minH, Math.min(maxH, safe.h));
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const x = clamp(cx - w / 2, safe.x, safe.x + safe.w - w);
  const y = clamp(cy - h / 2, safe.y, safe.y + safe.h - h);
  return { x: +x.toFixed(1), y: +y.toFixed(1), w: +w.toFixed(1), h: +h.toFixed(1) };
}

function zoneOf(box: PctBox, panel: PctBox): string {
  const cy = (box.y + box.h / 2 - panel.y) / panel.h;
  const cx = (box.x + box.w / 2 - panel.x) / panel.w;
  const vertical = cy < 0.3 ? "top" : cy < 0.45 ? "upper-middle" : cy < 0.6 ? "middle" : cy < 0.75 ? "lower-middle" : "bottom";
  const side = cx < 0.4 ? " left" : cx > 0.6 ? " right" : "";
  return `${vertical}${side}`;
}

async function findPanel(imageBuffer: Buffer, visionPanel: PctBox | null): Promise<PctBox> {
  let panel: PctBox = { x: 0, y: 0, w: 100, h: 100 };
  try {
    const frame = await detectDarkFrame(imageBuffer);
    if (frame.framed) {
      const inset = Math.max(frame.leftPct, frame.rightPct);
      panel = { x: frame.leftPct, y: inset, w: 100 - frame.leftPct - frame.rightPct, h: 100 - 2 * inset };
    }
  } catch {
    /* frame detection is best-effort */
  }
  if (visionPanel && visionPanel.w >= 35 && visionPanel.h >= 35) {
    const x0 = Math.max(panel.x, visionPanel.x);
    const y0 = Math.max(panel.y, visionPanel.y);
    const x1 = Math.min(panel.x + panel.w, visionPanel.x + visionPanel.w);
    const y1 = Math.min(panel.y + panel.h, visionPanel.y + visionPanel.h);
    if (x1 - x0 >= 35 && y1 - y0 >= 35) panel = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  return panel;
}

function safeArea(panel: PctBox): PctBox {
  return {
    x: panel.x + panel.w * SIDE_MARGIN,
    y: panel.y + panel.h * 0.07,
    w: panel.w * (1 - 2 * SIDE_MARGIN),
    h: panel.h * 0.86,
  };
}

async function askVision(imageBuffer: Buffer, mainTitle: string, subtitle: string, genre: string, titledCover: boolean) {
  const prompt = `You are the art director of a bestselling book-cover studio. Plan WHERE and HOW the title goes on this cover art.
Book: "${mainTitle}"${subtitle ? ` — extended title: "${subtitle}"` : ""} (${genre || "general"}).
${titledCover ? "The image already has old title lettering that will be erased; plan as if that lettering were not there.\n" : ""}
${EXEMPLAR_PLACEMENT_LESSONS}

Coordinates are PERCENT of the full image (x from left, y from top, w width, h height).
1. artPanel: the painted cover area only (exclude any picture frame, mat, or wall around a framed cover).
2. avoid: boxes the title must not cover, each with a kind: "face" (faces, eyes, heads), "key-object" (hands doing something important, the one main focal object), or "glow" (light halos, rays, glowing backgrounds, steam, sparkles — a title MAY sit over these, as many great covers do). Keep key-object boxes tight around the object itself.
3. pockets: exactly 3 candidate title pockets in DIFFERENT zones of the art (for example one top, one middle, one lower or side). Each is a calm or low-importance area where a title block 45-64% of the panel wide would look designed-in. Say what art is behind each one and score 1-10 for how professional the title would look there.
4. choice: index of the best pocket. Do not choose the top just because it is empty; choose the pocket a top cover designer would choose for THIS picture.
5. layout: "single" (whole title in the chosen pocket) or "split" (main title in the chosen pocket, extended title in a pocket LOWER on the cover, e.g. main title above the subject and extended title below it). The extended title is never above the main title and never at the top of the book. Use split only when it clearly helps.
6. titleLines: the main title broken into 2-5 short lines with role "hero" (big words) or "small" (little words like The, of, to, and the). Use every word exactly once, in order, spelled exactly.
7. subtitleLines: the extended title broken into short lines (role "sub"), every word exactly once, in order. Empty array if none.
8. align: "center", "left" or "right" (left/right only for a side-column pocket).

Respond with ONLY JSON:
{"artPanel":{"x":0,"y":0,"w":100,"h":100},"avoid":[{"label":"","kind":"face","x":0,"y":0,"w":0,"h":0}],"subject":"","pockets":[{"zone":"","x":0,"y":0,"w":0,"h":0,"behind":"","score":0,"why":""}],"choice":0,"layout":"single","subtitlePocket":null,"titleLines":[{"text":"","role":"hero"}],"subtitleLines":[{"text":"","role":"sub"}],"align":"center","reasoning":""}`;
  const imageUrl = `data:image/png;base64,${imageBuffer.toString("base64")}`;
  let lastError = "";
  for (const model of PLANNER_MODELS) {
    try {
      const response = await visionClient.chat.completions.create({
        model,
        messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: imageUrl, detail: "high" } }] }],
        max_tokens: 1200,
        temperature: 0.5,
        response_format: { type: "json_object" },
      });
      const message = response.choices[0]?.message;
      if (message?.refusal || !message?.content) {
        lastError = `${model} refused: ${message?.refusal || "empty reply"}`;
        continue;
      }
      return JSON.parse(message.content);
    } catch (error: any) {
      lastError = `${model}: ${error?.status || ""} ${error?.message || error}`;
    }
  }
  throw new Error(lastError || "no planner model answered");
}

/** gpt-4o refuses some cover images outright; gpt-4.1 reads them. */
export const PLANNER_MODELS = ["gpt-4.1", "gpt-4o"] as const;

/** Models sometimes answer in pixels despite being asked for percent. */
export function normalizeRawBoxes(raw: any, width: number, height: number): void {
  const fix = (b: any) => {
    if (!b || typeof b !== "object") return;
    const values = [b.x, b.y, b.w, b.h].map((v) => num(v, 0));
    if (Math.max(...values) <= 100) return;
    b.x = (num(b.x, 0) / width) * 100;
    b.w = (num(b.w, 0) / width) * 100;
    b.y = (num(b.y, 0) / height) * 100;
    b.h = (num(b.h, 0) / height) * 100;
  };
  fix(raw?.artPanel);
  for (const list of [raw?.avoid, raw?.pockets]) if (Array.isArray(list)) list.forEach(fix);
}

export async function planTitleComposition(options: {
  draftId: number;
  imageBuffer: Buffer;
  mainTitle: string;
  subtitle: string;
  genre: string;
  titledCover: boolean;
}): Promise<TitleCompositionPlan> {
  const { draftId, imageBuffer, mainTitle, subtitle, genre, titledCover } = options;
  let raw: any = null;
  try {
    raw = await askVision(imageBuffer, mainTitle, subtitle, genre, titledCover);
    const meta = await sharp(imageBuffer).metadata();
    normalizeRawBoxes(raw, meta.width || OUTPUT_PX, meta.height || OUTPUT_PX);
  } catch (error: any) {
    console.warn(`[Title-Composition] Draft ${draftId}: vision planner failed (${error?.status || ""} ${error?.code || ""} ${error?.message || error}); using fallback plan`);
  }
  return buildPlanFromRaw({ draftId, imageBuffer, mainTitle, subtitle, raw });
}

/**
 * Turn a planner reply ({artPanel, avoid, pockets, choice, layout, subtitlePocket, titleLines, subtitleLines, align})
 * into a bounds-checked plan: safe area, face-free lane, readable line sizes.
 */
export async function buildPlanFromRaw(options: {
  draftId: number;
  imageBuffer: Buffer;
  mainTitle: string;
  subtitle: string;
  raw: any;
  keepChoice?: boolean;
  /** Set the extended title on 1-3 balanced lines at a larger size, whether it shares the block or sits lower (Overlay #19). */
  strongSubtitle?: boolean;
}): Promise<TitleCompositionPlan> {
  const { draftId, imageBuffer, mainTitle, subtitle, raw } = options;
  const searchBreaks = !!options.keepChoice;
  const visionPanel = raw?.artPanel ? readBox(raw.artPanel, { x: 0, y: 0, w: 100, h: 100 }) : null;
  const panel = await findPanel(imageBuffer, visionPanel);
  const safe = safeArea(panel);
  const hardAvoid = Array.isArray(raw?.avoid) ? raw.avoid.filter((a: any) => a?.kind !== "glow") : [];
  const avoid = hardAvoid.map((a: any) => a?.label).filter(Boolean).join(", ");

  type Pocket = { box: PctBox; behind: string; score: number; why: string };
  const pockets: Pocket[] = Array.isArray(raw?.pockets)
    ? raw.pockets.map((p: any) => ({ box: readBox(p, { x: 20, y: 35, w: 60, h: 30 }), behind: String(p?.behind || ""), score: num(p?.score, 5), why: String(p?.why || "") }))
    : [];
  const avoidBoxes: PctBox[] = hardAvoid
    .map((a: any) => readBox(a, { x: 0, y: 0, w: 0, h: 0 }))
    .filter((b: PctBox) => b.w > 0 && b.h > 0);
  const minH = panel.h * 0.14;
  const maxH = panel.h * (options.strongSubtitle && subtitle ? 0.5 : 0.4);
  const source: TitleCompositionPlan["source"] = pockets.length ? "vision" : "fallback";
  const fallbackPocket: Pocket = {
    box: { x: 18, y: 38, w: 64, h: 30 },
    behind: "the calmest central area of the art",
    score: 5,
    why: "fallback: centered block in the middle of the art",
  };
  const choice = clamp(Math.round(num(raw?.choice, 0)), 0, Math.max(0, pockets.length - 1));
  let order = pockets.length
    ? [choice, ...pockets.map((_, i) => i).filter((i) => i !== choice).sort((a, b) => pockets[b].score - pockets[a].score)]
    : [];
  if (!options.keepChoice && order.length && lastZoneByDraft.get(draftId)?.startsWith("top")) {
    const isTop = (i: number) => zoneOf(fitInto(pockets[i].box, safe, panel.w, minH, maxH), panel).startsWith("top");
    if (isTop(choice)) {
      const ahead = order.filter((i) => !isTop(i) && pockets[i].score >= pockets[choice].score - 2);
      order = [...ahead, ...order.filter((i) => !ahead.includes(i))];
    }
  }
  const layout = raw?.layout === "split" && subtitle ? "split" : "single";

  const rawTitleLines: TitleLine[] = Array.isArray(raw?.titleLines)
    ? raw.titleLines.map((l: any) => ({ text: String(l?.text || "").trim(), role: l?.role === "small" ? "small" : "hero" })).filter((l: TitleLine) => l.text)
    : [];
  const usableTitleLines = rawTitleLines.length
    && rawTitleLines.length <= 5
    && rawTitleLines.every((l) => l.text.length <= 18)
    && linesMatch(rawTitleLines, mainTitle);
  const titleLines = usableTitleLines ? rawTitleLines : breakTitleLines(mainTitle);
  const rawSubLines: TitleLine[] = Array.isArray(raw?.subtitleLines)
    ? raw.subtitleLines.map((l: any) => ({ text: String(l?.text || "").trim(), role: "sub" as const })).filter((l: TitleLine) => l.text)
    : [];
  const subtitleWords = wordsOf(subtitle).length;
  const usableSubLines = rawSubLines.length
    && rawSubLines.length <= Math.max(1, Math.ceil(subtitleWords / 2))
    && rawSubLines.length <= 4
    && linesMatch(rawSubLines, subtitle);
  const subtitleLines = !subtitle
    ? []
    : options.strongSubtitle
      ? breakStrongSubtitle(subtitle)
      : usableSubLines ? rawSubLines : breakTitleLines(subtitle, 24, "sub");
  const minSubPx = options.strongSubtitle ? MIN_STRONG_SUB_PX : MIN_SUB_PX;
  const subMaxH = panel.h * (options.strongSubtitle ? 0.24 : 0.2);
  // An extended title is read after the main title: it may sit lower on the cover, never above the main title or at the top.
  const lowestSubtitleTop = panel.y + panel.h * 0.3;
  const belowMain = (sub: PctBox, main: PctBox) => sub.y >= main.y + main.h - 0.5 && sub.y >= lowestSubtitleTop;

  const subIndex = Math.round(num(raw?.subtitlePocket, -1));
  type Attempt = { pocket: Pocket; titleBox: PctBox; subtitleBox: PctBox | null; titleLines: TitleLine[]; linePx: number[]; subtitleLinePx: number[]; lead: number };
  const attempt = (pocket: Pocket, index: number): Attempt | null => {
    const lane = options.strongSubtitle ? freeSideLane(pocket.box, avoidBoxes, safe, panel) : freeLane(pocket.box, avoidBoxes, safe, panel);
    if (!lane) return null;
    const start = fitInto(pocket.box, lane, panel.w, Math.min(minH, lane.h), maxH);
    const subPocket = layout === "split" && pockets[subIndex] && subIndex !== index ? pockets[subIndex] : null;
    const subLane = subPocket ? freeLane(subPocket.box, avoidBoxes, safe, panel) : null;
    if (subPocket && subLane) {
      const main = sizeBlock(titleLines, [], mainTitle, start, lane, panel, maxH, MIN_HERO_PX, 150, searchBreaks);
      const sub = sizeBlock([], subtitleLines, "", fitInto(subPocket.box, subLane, panel.w, Math.min(panel.h * 0.08, subLane.h), subMaxH), subLane, panel, subMaxH, minSubPx, 64);
      if (belowMain(sub.box, main.box)) {
        return { pocket, titleBox: main.box, subtitleBox: sub.box, titleLines: main.titleLines, linePx: main.px, subtitleLinePx: sub.px, lead: leadPx(main.titleLines, main.px) };
      }
    }
    const all = sizeBlock(titleLines, subtitleLines, mainTitle, start, lane, panel, maxH, MIN_HERO_PX, 150, searchBreaks);
    const together: Attempt = {
      pocket,
      titleBox: all.box,
      subtitleBox: null,
      titleLines: all.titleLines,
      linePx: all.px.slice(0, all.titleLines.length),
      subtitleLinePx: all.px.slice(all.titleLines.length),
      lead: leadPx(all.titleLines, all.px.slice(0, all.titleLines.length)),
    };
    if (together.lead >= MIN_HERO_PX - 8 || !subtitleLines.length) return together;
    const main = sizeBlock(titleLines, [], mainTitle, start, lane, panel, maxH, MIN_HERO_PX, 150, searchBreaks);
    const otherLane = freeLanes(50, avoidBoxes, safe, panel)
      .map((l) => {
        const belowTop = Math.max(l.y, main.box.y + main.box.h, lowestSubtitleTop);
        return { ...l, y: belowTop, h: l.y + l.h - belowTop };
      })
      .filter((l) => l.h >= 8)
      .sort((a, b) => b.h - a.h)[0];
    if (!otherLane) return together;
    const subStart = fitInto({ x: 18, y: otherLane.y, w: 64, h: otherLane.h }, otherLane, panel.w, Math.min(panel.h * 0.08, otherLane.h), subMaxH);
    const sub = sizeBlock([], subtitleLines, "", subStart, otherLane, panel, subMaxH, minSubPx, 64);
    const splitLead = leadPx(main.titleLines, main.px);
    if (splitLead <= together.lead || !belowMain(sub.box, main.box)) return together;
    return { pocket, titleBox: main.box, subtitleBox: sub.box, titleLines: main.titleLines, linePx: main.px, subtitleLinePx: sub.px, lead: splitLead };
  };
  let best: Attempt | null = null;
  for (const index of order) {
    const result = attempt(pockets[index], index);
    if (!result) continue;
    if (!best || result.lead > best.lead) best = result;
    if (result.lead >= MIN_HERO_PX - 8) {
      best = result;
      break;
    }
  }
  if (!best) best = attempt(fallbackPocket, -1)!;
  const chosen = best.pocket;
  const finalTitleBox = best.titleBox;
  const subtitleBox = best.subtitleBox;
  const finalTitleLines = best.titleLines;
  const linePx = best.linePx;
  const subtitleLinePx = best.subtitleLinePx;

  const zone = zoneOf(finalTitleBox, panel);
  lastZoneByDraft.set(draftId, zone);
  const align = raw?.align === "left" || raw?.align === "right" ? raw.align : "center";
  return {
    source,
    panel,
    safe,
    zone,
    pocket: chosen.why,
    behind: chosen.behind,
    avoid,
    align,
    titleBox: finalTitleBox,
    subtitleBox,
    titleLines: finalTitleLines,
    subtitleLines,
    linePx,
    subtitleLinePx,
    reasoning: String(raw?.reasoning || chosen.why || ""),
  };
}

function px(pct: number): number {
  return Math.round((pct / 100) * OUTPUT_PX);
}

function boxText(box: PctBox): string {
  return `x ${px(box.x)}-${px(box.x + box.w)} px, y ${px(box.y)}-${px(box.y + box.h)} px (${box.x.toFixed(0)}-${(box.x + box.w).toFixed(0)}% across, ${box.y.toFixed(0)}-${(box.y + box.h).toFixed(0)}% down)`;
}

export function formatCompositionBrief(plan: TitleCompositionPlan): string {
  const lineList = (lines: TitleLine[], sizes: number[]) =>
    lines.map((l, i) => `  ${i + 1}. "${l.text}" — ${l.role === "hero" ? "HERO word(s), large" : l.role === "small" ? "small connecting word(s)" : "extended title"}, about ${sizes[i]}px tall`).join("\n");
  const subtitlePart = plan.subtitleLines.length
    ? plan.subtitleBox
      ? `\nEXTENDED TITLE goes in its own pocket: ${boxText(plan.subtitleBox)}. Lines:\n${lineList(plan.subtitleLines, plan.subtitleLinePx)}`
      : `\nThen the EXTENDED TITLE beneath it, inside the same box:\n${lineList(plan.subtitleLines, plan.subtitleLinePx)}`
    : "";
  return `TITLE COMPOSITION PLAN (this overrides any earlier size, width, line-break or placement targets):
- The painted art panel is ${boxText(plan.panel)}. SAFE AREA for every letter: ${boxText(plan.safe)}. Nothing may touch or cross the left or right edge of the safe area.
- Place the MAIN TITLE inside this box: ${boxText(plan.titleBox)} — the ${plan.zone} of the art (${plan.pocket || "a pocket the painting creates"}). Behind it: ${plan.behind || "calm, low-detail art"}.
- Lines, top to bottom, ${plan.align === "center" ? "centered in the box" : `aligned ${plan.align} inside the box`}:
${lineList(plan.titleLines, plan.linePx)}${subtitlePart}
- Every stroke, serif, swash, glow and shadow stays INSIDE the box. If a line looks too wide, make its letters smaller; never make it wider and never let it reach the cover edges. Keep normal letter spacing.
- The title may sit in front of low-importance art with a soft glow or shadow for separation${plan.avoid ? `, but never over: ${plan.avoid}` : ""}.
- Do not move the title away from this planned pocket, and do not spread it across the full width.`;
}
