import OpenAI from "openai";
import { createCanvas, loadImage } from "canvas";

/**
 * Overlay #15 art study: measures this cover's real colors from its pixels, derives title colors that
 * stay readable where the title can sit, and asks a vision model to pair real cover typefaces with the art.
 */

type Rgb = { r: number; g: number; b: number };
export type PaletteSwatch = { hex: string; name: string; share: number; saturation: number; lightness: number };
export type BandStudy = {
  band: string;
  averageHex: string;
  averageName: string;
  tone: "light" | "dark" | "mid";
  busy: boolean;
  titleHex: string;
  titleName: string;
  titleContrast: number;
  accentHex: string;
  accentName: string;
  edgeHex: string;
  edgeName: string;
};
export type ArtColorStudy = {
  palette: PaletteSwatch[];
  temperature: "warm" | "cool" | "neutral";
  colorfulness: "colorful" | "muted";
  bands: BandStudy[];
};
export type ArtTypeStudy = {
  artStyle: string;
  mood: string;
  emptiestArea: string;
  keyObjectColor: string;
  titleTypeface: string;
  subtitleTypeface: string;
  treatment: string;
  titleColorPlan: string;
  reasoning: string;
};

const visionClient = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.OPENAI_API_KEY ? undefined : process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
  maxRetries: 1,
});

function hex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function toHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  h *= 60;
  return { h, s, l };
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function colorName(rgb: Rgb): string {
  const { h, s, l } = toHsl(rgb);
  if (s < 0.12) {
    if (l > 0.9) return "white";
    if (l > 0.75) return "pale gray";
    if (l > 0.45) return "gray";
    if (l > 0.18) return "charcoal";
    return "near-black";
  }
  const hueNames: [number, string][] = [
    [12, "red"], [28, "red-orange"], [42, "orange"], [55, "amber"], [68, "yellow"], [85, "yellow-green"],
    [150, "green"], [175, "teal"], [200, "cyan-blue"], [235, "blue"], [265, "indigo"], [290, "violet"],
    [325, "magenta"], [345, "rose"], [361, "red"],
  ];
  let hue = hueNames.find(([max]) => h < max)?.[1] || "red";
  if (s < 0.35 && (hue === "orange" || hue === "amber" || hue === "red-orange") && l > 0.7) hue = "cream";
  else if ((hue === "orange" || hue === "red-orange") && l < 0.35) hue = "brown";
  const shade = l > 0.82 ? "pale " : l > 0.65 ? "light " : l < 0.22 ? "deep " : l < 0.38 ? "dark " : "";
  const tone = s < 0.3 ? "muted " : s > 0.75 && l > 0.3 && l < 0.7 ? "vivid " : "";
  return `${shade}${tone}${hue}`.trim();
}

async function readPixels(imageBuffer: Buffer, maxWidth = 160): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const image = await loadImage(imageBuffer);
  const scale = Math.min(1, maxWidth / image.width);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, width, height);
  return { data: ctx.getImageData(0, 0, width, height).data, width, height };
}

function extractPalette(pixels: { data: Uint8ClampedArray }, limit = 8): PaletteSwatch[] {
  const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
  let total = 0;
  for (let i = 0; i < pixels.data.length; i += 4) {
    const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2];
    const key = `${r >> 5},${g >> 5},${b >> 5}`;
    const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
    bucket.r += r; bucket.g += g; bucket.b += b; bucket.n++;
    buckets.set(key, bucket);
    total++;
  }
  const swatches = [...buckets.values()]
    .map((bk) => ({ rgb: { r: bk.r / bk.n, g: bk.g / bk.n, b: bk.b / bk.n }, share: bk.n / total }))
    .sort((a, b) => b.share - a.share);
  const merged: { rgb: Rgb; share: number }[] = [];
  for (const sw of swatches) {
    const near = merged.find((m) => Math.abs(m.rgb.r - sw.rgb.r) + Math.abs(m.rgb.g - sw.rgb.g) + Math.abs(m.rgb.b - sw.rgb.b) < 60);
    if (near) near.share += sw.share;
    else merged.push({ ...sw });
  }
  return merged
    .sort((a, b) => b.share - a.share)
    .slice(0, limit)
    .map(({ rgb, share }) => {
      const { s, l } = toHsl(rgb);
      return { hex: hex(rgb), name: colorName(rgb), share, saturation: s, lightness: l };
    });
}

function parseHex(value: string): Rgb {
  const n = parseInt(value.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function bandStats(pixels: { data: Uint8ClampedArray; width: number; height: number }, y0: number, y1: number, x0 = 0.1, x1 = 0.9) {
  let r = 0, g = 0, b = 0, n = 0, edge = 0;
  const xs = Math.floor(pixels.width * x0), xe = Math.ceil(pixels.width * x1);
  for (let y = Math.floor(pixels.height * y0); y < Math.floor(pixels.height * y1); y++) {
    for (let x = xs; x < xe; x++) {
      const i = (y * pixels.width + x) * 4;
      r += pixels.data[i]; g += pixels.data[i + 1]; b += pixels.data[i + 2]; n++;
      if (x + 1 < xe) {
        const j = i + 4;
        edge += (Math.abs(pixels.data[i] - pixels.data[j]) + Math.abs(pixels.data[i + 1] - pixels.data[j + 1]) + Math.abs(pixels.data[i + 2] - pixels.data[j + 2])) / 765;
      }
    }
  }
  return { avg: { r: r / Math.max(1, n), g: g / Math.max(1, n), b: b / Math.max(1, n) }, busyness: edge / Math.max(1, n) };
}

/** Push a palette hue lighter or darker until it reads against the background, keeping the art's hue. */
function readableFromHue(source: Rgb, background: Rgb, minContrast: number): Rgb {
  const { h, s } = toHsl(source);
  const goLight = relativeLuminance(background) < 0.3;
  const sat = Math.min(s, 0.55);
  for (let step = 0; step <= 20; step++) {
    const l = goLight ? 0.6 + step * 0.019 : 0.4 - step * 0.019;
    const candidate = fromHsl(h, sat, Math.max(0.04, Math.min(0.97, l)));
    if (contrastRatio(candidate, background) >= minContrast) return candidate;
  }
  return goLight ? { r: 250, g: 247, b: 240 } : { r: 18, g: 16, b: 20 };
}

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function studyBand(band: BandStudy["band"], avg: Rgb, busyness: number, palette: PaletteSwatch[]): BandStudy {
  const paletteRgb = palette.map((p) => ({ swatch: p, rgb: parseHex(p.hex) }));
  const byContrast = [...paletteRgb].sort((a, b) => contrastRatio(b.rgb, avg) - contrastRatio(a.rgb, avg));
  const bestDirect = byContrast.find((p) => contrastRatio(p.rgb, avg) >= 4.5);
  const titleRgb = bestDirect ? bestDirect.rgb : readableFromHue(byContrast[0]?.rgb || avg, avg, 4.5);
  const titleHue = toHsl(titleRgb).h;
  const accentSource = [...paletteRgb]
    .filter((p) => p.swatch.saturation > 0.3 && hueDistance(toHsl(p.rgb).h, titleHue) > 30)
    .sort((a, b) => b.swatch.saturation - a.swatch.saturation)[0];
  const accentRgb = accentSource
    ? contrastRatio(accentSource.rgb, avg) >= 3 ? accentSource.rgb : readableFromHue(accentSource.rgb, avg, 3)
    : readableFromHue(titleRgb, avg, 3);
  const titleIsLight = relativeLuminance(titleRgb) > relativeLuminance(avg);
  const edgeSource = [...paletteRgb].sort((a, b) =>
    titleIsLight ? a.swatch.lightness - b.swatch.lightness : b.swatch.lightness - a.swatch.lightness,
  )[0];
  const edgeRgb = edgeSource?.rgb || (titleIsLight ? { r: 15, g: 12, b: 10 } : { r: 245, g: 240, b: 230 });
  const lum = relativeLuminance(avg);
  return {
    band,
    averageHex: hex(avg),
    averageName: colorName(avg),
    tone: lum > 0.45 ? "light" : lum < 0.18 ? "dark" : "mid",
    busy: busyness > 0.06,
    titleHex: hex(titleRgb),
    titleName: colorName(titleRgb),
    titleContrast: Math.round(contrastRatio(titleRgb, avg) * 10) / 10,
    accentHex: hex(accentRgb),
    accentName: colorName(accentRgb),
    edgeHex: hex(edgeRgb),
    edgeName: colorName(edgeRgb),
  };
}

export type FocusBox = { x: number; y: number; w: number; h: number; label: string };

export async function measureArtColors(imageBuffer: Buffer, focusBox?: FocusBox): Promise<ArtColorStudy> {
  const pixels = await readPixels(imageBuffer);
  const palette = extractPalette(pixels);
  let warm = 0, cool = 0, sat = 0;
  for (const p of palette) {
    const { h, s } = toHsl(parseHex(p.hex));
    sat += s * p.share;
    if (s < 0.15) continue;
    if (h < 70 || h >= 330) warm += p.share;
    else if (h >= 160 && h < 300) cool += p.share;
  }
  const bandsDef: [string, number, number][] = [["top", 0.03, 0.3], ["middle", 0.35, 0.65], ["bottom", 0.7, 0.97]];
  const bands = bandsDef.map(([band, y0, y1]) => {
    const { avg, busyness } = bandStats(pixels, y0, y1);
    return studyBand(band, avg, busyness, palette);
  });
  if (focusBox) {
    const { avg, busyness } = bandStats(
      pixels,
      focusBox.y / 100,
      Math.min(1, (focusBox.y + focusBox.h) / 100),
      focusBox.x / 100,
      Math.min(1, (focusBox.x + focusBox.w) / 100),
    );
    bands.unshift(studyBand(focusBox.label, avg, busyness, palette));
  }
  return {
    palette,
    temperature: warm > cool * 1.5 ? "warm" : cool > warm * 1.5 ? "cool" : "neutral",
    colorfulness: sat > 0.35 ? "colorful" : "muted",
    bands,
  };
}

/** Real cover typefaces grouped by visual personality, not by a single genre. */
export const COVER_TYPEFACE_CATALOG = `- Trajan / Cinzel: carved Roman capitals; epic, historical, mythic, classic fantasy.
- Cormorant Garamond / Garamond: refined old-style serif; literary, historical, memoir, quiet elegance.
- Playfair Display / Didot / Bodoni: high-contrast modern serif; romance, glamour, women's fiction, sophistication.
- Libre Baskerville / Caslon: sturdy bookish serif; literary, classics, nonfiction with authority.
- Abril Fatface / Ultra: heavy display serif; bold self-help, vintage, retro posters.
- Bebas Neue / Oswald / Anton / League Gothic: tall condensed sans capitals; thriller, crime, action, business.
- Montserrat / Futura / Gotham: clean geometric sans; self-help, business, productivity, modern nonfiction.
- Orbitron / Exo / Eurostile: technical wide geometric; science fiction, technology, future.
- Uncial / Blackletter (Cloister, UnifrakturMaguntia): medieval manuscript; dark fantasy, gothic, legends.
- Creepster / Nosifer / distressed grunge serif: decayed or scratched; horror, dark suspense.
- Great Vibes / Allura / Pinyon Script: flowing formal script; romance, weddings, poetry (pair with a serif or small caps).
- Dancing Script / Pacifico: casual brush script; cozy, cookbook, lighthearted romance.
- Fredoka / Baloo / Luckiest Guy / hand-lettered crayon: rounded playful; children's books, picture books, activity books.
- Amatic SC / hand-drawn pen lettering: handmade, crafty, coloring and journal books.
- Art Deco display (Poiret One, Limelight, Broadway): 1920s glamour, mysteries, jazz age.
- Western slab (Rye, Clarendon wood type): westerns, frontier, vintage Americana.
- Brush calligraphy / sumi ink strokes: Asian-inspired, martial, spiritual, nature.
- Engraved copperplate (Copperplate Gothic): finance, law, old-money, formal nonfiction.`;

async function studyTypography(imageBuffer: Buffer, title: string, genre: string, colors: ArtColorStudy, models: readonly string[] = ["gpt-4o"]): Promise<ArtTypeStudy | null> {
  const imageUrl = `data:image/png;base64,${imageBuffer.toString("base64")}`;
  const measured = colors.bands
    .map((b) => `${b.band}: background ${b.averageName} ${b.averageHex} (${b.tone}${b.busy ? ", busy" : ", calm"}); readable title color ${b.titleName} ${b.titleHex} (contrast ${b.titleContrast}:1); accent ${b.accentName} ${b.accentHex}; edge/shadow ${b.edgeName} ${b.edgeHex}`)
    .join("\n");
  const prompt = `You are a bestselling book-cover typographer. Study this cover art for "${title}" (${genre || "general"}).
Ignore any lettering already painted on it; judge only the ARTWORK (its subject, painting style, era, lighting, mood).

Measured palette from the pixels: ${colors.palette.map((p) => `${p.name} ${p.hex} ${(p.share * 100).toFixed(0)}%`).join(", ")}.
Overall: ${colors.temperature}, ${colors.colorfulness}.
Measured readable options per area:
${measured}

Typeface catalog (choose real typefaces; you may name another real typeface if it fits better):
${COVER_TYPEFACE_CATALOG}

Choose the lettering that belongs to THIS art. Pull the title color from a meaningful object or light in the art when it stays readable; otherwise use the measured readable color for the area where the title should go. Do not default to gold: use gold only if gold or warm metal truly dominates the art's light or key object.

Respond with ONLY JSON:
{"artStyle":"...","mood":"...","emptiestArea":"top/middle/bottom and side","keyObjectColor":"object name + color name + #hex taken from the art","titleTypeface":"typeface name + weight/case","subtitleTypeface":"pairing typeface + weight/case","treatment":"finish/effect that matches the art's medium and light (e.g. soft inner glow, letterpress, painted brush, chrome, chalk, embossed, flat ink, drop shadow)","titleColorPlan":"title color name #hex, accent word color name #hex, outline/shadow color name #hex, and which area","reasoning":"one or two sentences"}`;
  for (const model of models) {
    const response = await visionClient.chat.completions.create({
      model,
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: imageUrl, detail: "low" } }] }],
      max_tokens: 500,
      temperature: 0.7,
      response_format: { type: "json_object" },
    });
    const parsed = JSON.parse(response.choices[0]?.message?.content || "{}");
    if (parsed.titleTypeface && parsed.titleColorPlan) return parsed as ArtTypeStudy;
  }
  return null;
}

export function formatArtStudyBrief(colors: ArtColorStudy, type: ArtTypeStudy | null): string {
  const bandLines = colors.bands
    .map((b) => `- ${b.band.toUpperCase()} area is ${b.averageName} ${b.averageHex} (${b.tone}${b.busy ? ", busy detail" : ", calm"}): title ${b.titleName} ${b.titleHex} reads at ${b.titleContrast}:1, accent ${b.accentName} ${b.accentHex}, outline/shadow ${b.edgeName} ${b.edgeHex}.`)
    .join("\n");
  const typeBlock = type
    ? `TYPOGRAPHY STUDY OF THIS ART:
- Art style: ${type.artStyle}. Mood: ${type.mood}. Emptiest area: ${type.emptiestArea}.
- Key object color in the art: ${type.keyObjectColor}.
- Title lettering: ${type.titleTypeface}. Subtitle lettering: ${type.subtitleTypeface}.
- Finish: ${type.treatment}.
- Color plan: ${type.titleColorPlan}.
- Why: ${type.reasoning}`
    : `TYPOGRAPHY: Choose real cover typefaces that match this art's painting style, era and mood from this catalog:
${COVER_TYPEFACE_CATALOG}`;
  return `ART COLOR STUDY (measured from this cover's own pixels):
- Palette: ${colors.palette.slice(0, 6).map((p) => `${p.name} ${p.hex} (${(p.share * 100).toFixed(0)}%)`).join(", ")}.
- The art is ${colors.temperature} and ${colors.colorfulness}. ${colors.colorfulness === "colorful" ? "On colorful art, let a calm color from the palette carry the title and save the vivid accent for one key word." : "On muted art, the title may carry the boldest color from the palette so it becomes the focal point."}
${bandLines}
Use these colors from the art. Choose the title area first, then use that area's readable title color (or the key-object color if it reads as well), the accent on one key word, and the outline/shadow color for depth. Do not invent colors that are not in this painting, and do not default to gold unless gold is truly in the art.

${typeBlock}
Paint the lettering in the style of the named typefaces (the shapes, weight and character), spelled exactly as given.`;
}

export async function buildArtStudyBrief(options: { imageBuffer: Buffer; title: string; genre: string; focusBox?: FocusBox; models?: readonly string[] }): Promise<{ brief: string; summary: string }> {
  const colors = await measureArtColors(options.imageBuffer, options.focusBox);
  let type: ArtTypeStudy | null = null;
  try {
    type = await studyTypography(options.imageBuffer, options.title, options.genre, colors, options.models);
  } catch (error: any) {
    console.warn(`[Creative-Art-Study] Typography study failed (${error?.status || ""} ${error?.code || ""} ${error?.message || error}); using measured colors and the typeface catalog`);
  }
  const summary = type
    ? `font=${type.titleTypeface} / ${type.subtitleTypeface}; colors=${type.titleColorPlan}`
    : `font=catalog; colors=${colors.bands.map((b) => `${b.band}:${b.titleHex}/${b.accentHex}`).join(" ")}`;
  return { brief: formatArtStudyBrief(colors, type), summary };
}
