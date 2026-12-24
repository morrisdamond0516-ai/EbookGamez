import { createCanvas, loadImage } from "canvas";
import {
  FONT_GUIDE,
  PLACEMENT_EXAMPLES,
  analyzeCoverImage,
} from "./contentStudio";
import type { CoverTitleDesignSource } from "@shared/coverTitleDesignSource";

type PixelBuffer = {
  data: Uint8ClampedArray | Buffer;
  width: number;
  height: number;
};

type EmptyArea = { x: number; y: number; width: number; height: number; complexity?: number };
type FocalPoint = { x: number; y: number; strength: number };

function hex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function brightness(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

async function readPixels(imageBuffer: Buffer): Promise<PixelBuffer> {
  const image = await loadImage(imageBuffer);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const imageData = ctx.getImageData(0, 0, image.width, image.height);
  return { data: imageData.data, width: image.width, height: image.height };
}

function dominantColors(pixels: PixelBuffer, step: number, quant: number, limit: number): string[] {
  const counts = new Map<string, number>();
  for (let i = 0; i < pixels.data.length; i += step) {
    const r = Math.round(pixels.data[i] / quant) * quant;
    const g = Math.round(pixels.data[i + 1] / quant) * quant;
    const b = Math.round(pixels.data[i + 2] / quant) * quant;
    const key = `${r},${g},${b}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key]) => {
      const [r, g, b] = key.split(",").map(Number);
      return hex(r, g, b);
    });
}

function averageBrightness(pixels: PixelBuffer): number {
  let total = 0;
  let count = 0;
  for (let i = 0; i < pixels.data.length; i += 16) {
    total += brightness(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]) / 255;
    count++;
  }
  return count ? total / count : 0.5;
}

function regionBrightness(pixels: PixelBuffer, startY: number, endY: number): number {
  let sum = 0;
  let count = 0;
  for (let y = startY; y < endY; y += 5) {
    for (let x = 0; x < pixels.width; x += 5) {
      const idx = (y * pixels.width + x) * 4;
      sum += brightness(pixels.data[idx], pixels.data[idx + 1], pixels.data[idx + 2]);
      count++;
    }
  }
  return count ? sum / count : 128;
}

function areaComplexity(pixels: PixelBuffer, x: number, y: number, width: number, height: number): number {
  let total = 0;
  let samples = 0;
  for (let py = y; py < y + height && py < pixels.height; py += 5) {
    for (let px = x; px < x + width && px < pixels.width; px += 5) {
      const index = (py * pixels.width + px) * 4;
      if (px + 5 < pixels.width) {
        const next = (py * pixels.width + (px + 5)) * 4;
        total += Math.abs(pixels.data[index] - pixels.data[next])
          + Math.abs(pixels.data[index + 1] - pixels.data[next + 1])
          + Math.abs(pixels.data[index + 2] - pixels.data[next + 2]);
        samples++;
      }
    }
  }
  return samples ? total / (samples * 765) : 1;
}

function findAnalyzerEmptyAreas(pixels: PixelBuffer): EmptyArea[] {
  const gridSize = 8;
  const areas: EmptyArea[] = [];
  for (let gy = 0; gy < gridSize; gy++) {
    for (let gx = 0; gx < gridSize; gx++) {
      const x = Math.floor((gx / gridSize) * pixels.width);
      const y = Math.floor((gy / gridSize) * pixels.height);
      const cellWidth = Math.floor(pixels.width / gridSize);
      const cellHeight = Math.floor(pixels.height / gridSize);
      const complexity = areaComplexity(pixels, x, y, cellWidth, cellHeight);
      if (complexity < 0.35) {
        areas.push({
          x: (gx / gridSize) * 100,
          y: (gy / gridSize) * 100,
          width: 100 / gridSize,
          height: 100 / gridSize,
          complexity,
        });
      }
    }
  }
  return areas.sort((a, b) => (b.width * b.height) - (a.width * a.height)).slice(0, 8);
}

function findAnalyzerFocalPoints(pixels: PixelBuffer): FocalPoint[] {
  const points: FocalPoint[] = [];
  const step = 20;
  for (let y = step; y < pixels.height - step; y += step) {
    for (let x = step; x < pixels.width - step; x += step) {
      let edgeSum = 0;
      let samples = 0;
      for (let py = y - step / 2; py < y + step / 2 && py < pixels.height - 1; py += 3) {
        for (let px = x - step / 2; px < x + step / 2 && px < pixels.width - 1; px += 3) {
          if (px < 0 || py < 0) continue;
          const idx = (Math.floor(py) * pixels.width + Math.floor(px)) * 4;
          const gx = Math.abs(pixels.data[idx] - pixels.data[idx + 4]);
          const gy = Math.abs(pixels.data[idx] - pixels.data[idx + pixels.width * 4]);
          edgeSum += (gx + gy) / 510;
          samples++;
        }
      }
      const strength = samples ? edgeSum / samples : 0;
      if (strength > 0.6) {
        points.push({ x: (x / pixels.width) * 100, y: (y / pixels.height) * 100, strength });
      }
    }
  }
  return points.sort((a, b) => b.strength - a.strength).slice(0, 10);
}

function overlap(a: EmptyArea, b: EmptyArea): number {
  const xOverlap = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const area = a.width * a.height;
  return area > 0 ? (xOverlap * yOverlap) / area : 0;
}

function chooseAnalyzerPlacement(emptyAreas: EmptyArea[], focalPoints: FocalPoint[]) {
  const candidates = [
    { x: 10, y: 5, width: 80, height: 25, position: "top" as const, score: 0 },
    { x: 10, y: 40, width: 80, height: 20, position: "center" as const, score: 0 },
    { x: 10, y: 75, width: 80, height: 20, position: "bottom" as const, score: 0 },
  ];
  for (const placement of candidates) {
    let score = 50;
    if (placement.position === "top") score += 20;
    for (const empty of emptyAreas) score += overlap(placement, empty) * 30;
    for (const focal of focalPoints) {
      if (
        focal.x >= placement.x && focal.x <= placement.x + placement.width
        && focal.y >= placement.y && focal.y <= placement.y + placement.height
      ) {
        score -= focal.strength * 40;
      }
    }
    placement.score = score;
  }
  return candidates.sort((a, b) => b.score - a.score)[0];
}

function findPerfectionEmptySpaces(pixels: PixelBuffer): EmptyArea[] {
  const spaces: EmptyArea[] = [];
  const gridSize = 6;
  for (let gy = 0; gy < gridSize; gy++) {
    for (let gx = 0; gx < gridSize; gx++) {
      const cellW = pixels.width / gridSize;
      const cellH = pixels.height / gridSize;
      const values: number[] = [];
      for (let y = gy * cellH; y < (gy + 1) * cellH && y < pixels.height; y += 4) {
        for (let x = gx * cellW; x < (gx + 1) * cellW && x < pixels.width; x += 4) {
          const i = (Math.floor(y) * pixels.width + Math.floor(x)) * 4;
          values.push((pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3);
        }
      }
      if (!values.length) continue;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
      if (Math.sqrt(variance) / 255 < 0.1) {
        spaces.push({
          x: ((gx * cellW + cellW / 2) / pixels.width) * 100,
          y: ((gy * cellH + cellH / 2) / pixels.height) * 100,
          width: (cellW / pixels.width) * 100,
          height: (cellH / pixels.height) * 100,
        });
      }
    }
  }
  return spaces.slice(0, 5);
}

function genreFonts(genre: string): string {
  const genreLower = genre.toLowerCase();
  const relevant = Object.entries(FONT_GUIDE)
    .filter(([, info]) =>
      info.genres.some((g) => genreLower.includes(g.toLowerCase()))
      || info.mood.some((m) => genreLower.includes(m.toLowerCase())),
    )
    .slice(0, 5);
  const fallback = ["Cinzel", "Playfair Display", "Oswald", "Great Vibes", "Montserrat"] as const;
  const fonts = relevant.length >= 3
    ? relevant
    : fallback.map((name) => [name, FONT_GUIDE[name]] as const);
  return fonts
    .map(([name, info]) => `- ${name}: ${info.description} Colors: ${info.colors.join(", ")}. Best positions: ${info.bestPositions.join(", ")}.`)
    .join("\n");
}

function genrePlacements(genre: string): string {
  const genreLower = genre.toLowerCase();
  const relevant = PLACEMENT_EXAMPLES.filter((ex) =>
    ex.genreMatch.some((g) => genreLower.includes(g.toLowerCase())),
  ).slice(0, 3);
  const placements = relevant.length >= 2 ? relevant : PLACEMENT_EXAMPLES.slice(0, 4);
  return placements
    .map((ex) => `- ${ex.name}: ${ex.description} Title at ${ex.titlePosition}, effect ${ex.effect}.`)
    .join("\n");
}

async function buildContentStudioBrief(options: {
  imageBuffer?: Buffer | null;
  title: string;
  genre: string;
  description: string;
}): Promise<string> {
  let analysisBlock = "No finished cover was available to inspect. Use the title, genre, font guide, and placement examples below.";
  if (options.imageBuffer) {
    try {
      const imageUrl = `data:image/png;base64,${options.imageBuffer.toString("base64")}`;
      const analysis = await analyzeCoverImage(imageUrl, options.title, "EbookGamez", options.genre);
      analysisBlock = `COVER ANALYSIS FROM contentStudio.ts:
- Dominant colors: ${(analysis.dominantColors || []).join(", ") || "unknown"}
- Image style: ${analysis.imageStyle || "unknown"}
- Empty areas: ${(analysis.emptyAreas || []).join(", ") || "unknown"}
- Suggested title font: ${analysis.suggestedTypography?.titleFont || "choose from the font guide"}
- Suggested title color: ${analysis.suggestedTypography?.titleColor || "extract from the cover"}
- Suggested effect: ${analysis.suggestedTypography?.effect || "complement the art"}
- Suggested placement from analysis: ${analysis.suggestedTypography?.titlePosition || "use an empty area"}
- Reasoning: ${analysis.suggestedTypography?.reasoning || "place the title in a clear open area"}

Use the empty areas, extracted colors, and suggested lettering. If an empty area other than the top is clearly better for THIS cover, place the title there. Keep the title off faces and the main subject.`;
    } catch (error: any) {
      analysisBlock = `Cover analysis from contentStudio.ts could not finish (${error?.message || "unknown error"}). Use the font guide and placement examples, and inspect the cover image directly.`;
    }
  }

  return `===== TITLE DESIGN SOURCE: server/contentStudio.ts =====
${analysisBlock}

FONT GUIDE FOR ${options.genre.toUpperCase()}:
${genreFonts(options.genre)}

PLACEMENT EXAMPLES:
${genrePlacements(options.genre)}

DESIGN RULES FROM THE TYPOGRAPHY RESEARCH:
- Extract colors from THIS cover. Do not use generic genre colors.
- Choose a font, color, and effect that belong to this painting.
- Place the title in an open or unused area of this cover.
- Make the title look like a designed published-book title, with contrast, depth, and a treatment that fits the art.
${options.description ? `- Story context: ${options.description.substring(0, 280)}` : ""}`;
}

async function buildCoverImageAnalyzerBrief(imageBuffer: Buffer, title: string, genre: string): Promise<string> {
  const pixels = await readPixels(imageBuffer);
  const colors = dominantColors(pixels, 40, 32, 5);
  const emptyAreas = findAnalyzerEmptyAreas(pixels);
  const focalPoints = findAnalyzerFocalPoints(pixels);
  const placement = chooseAnalyzerPlacement(emptyAreas, focalPoints);
  const third = Math.floor(pixels.height / 3);
  const brightnessLevels = {
    overall: regionBrightness(pixels, 0, pixels.height),
    top: regionBrightness(pixels, 0, third),
    center: regionBrightness(pixels, third, third * 2),
    bottom: regionBrightness(pixels, third * 2, pixels.height),
  };
  const areaBrightness = placement.position === "top"
    ? brightnessLevels.top
    : placement.position === "bottom"
      ? brightnessLevels.bottom
      : brightnessLevels.center;
  const titleColor = areaBrightness > 128 ? "#1A1A1A" : "#FFFFFF";
  const accent = colors[0] || "#F5F5F5";

  return `===== TITLE DESIGN SOURCE: client/src/lib/cover-image-analyzer.ts =====
Inspected the actual cover pixels for "${title}" (${genre}).

DOMINANT COLORS: ${colors.join(", ")}
EMPTY AREAS: ${emptyAreas.map((a) => `${a.x.toFixed(0)}%,${a.y.toFixed(0)}% ${a.width.toFixed(0)}x${a.height.toFixed(0)}`).join("; ") || "none found"}
FOCAL POINTS: ${focalPoints.slice(0, 5).map((p) => `${p.x.toFixed(0)}%,${p.y.toFixed(0)}%`).join("; ") || "none found"}
OPTIMAL PLACEMENT: ${placement.position} at ${placement.x}% from left, ${placement.y}% from top, ${placement.width}% wide by ${placement.height}% tall
TITLE COLOR FOR CONTRAST: ${titleColor}
ACCENT COLOR FROM COVER: ${accent}
BRIGHTNESS: overall ${brightnessLevels.overall.toFixed(0)}, top ${brightnessLevels.top.toFixed(0)}, center ${brightnessLevels.center.toFixed(0)}, bottom ${brightnessLevels.bottom.toFixed(0)}

Place the title in that optimal empty area. Use ${titleColor} or a cover-extracted color that stays readable there. Keep the title off focal points, faces, and the main subject.`;
}

async function buildTitlePerfectionBrief(imageBuffer: Buffer, title: string, genre: string): Promise<string> {
  const pixels = await readPixels(imageBuffer);
  const colors = dominantColors(pixels, 16, 32, 8);
  const emptySpaces = findPerfectionEmptySpaces(pixels);
  const avg = averageBrightness(pixels);
  const mood = avg < 0.3 ? "mysterious" : avg > 0.7 ? "serene" : "balanced";
  const words = title.split(/\s+/).filter(Boolean);
  const bestSpace = emptySpaces[0] || { x: 50, y: 30, width: 80, height: 30 };
  const layoutType = words.length <= 2 && emptySpaces.length > 2
    ? "simple"
    : genre.toLowerCase().includes("children") || genre.toLowerCase().includes("fantasy")
      ? "curved"
      : words.length >= 5
        ? "staggered"
        : "simple";
  const primary = colors[0] || "#F5F0E1";
  const secondary = colors[1] || "#FFD700";
  const accent = colors[2] || secondary;
  const effect = genre.toLowerCase().includes("fantasy")
    ? "gold-glow"
    : genre.toLowerCase().includes("romance")
      ? "elegant-glow"
      : "soft-shadow";

  return `===== TITLE DESIGN SOURCE: client/src/lib/title-perfection-engine.ts =====
Pixel analysis of this cover for "${title}" (${genre}).

DOMINANT COLORS: ${colors.join(", ")}
AVERAGE BRIGHTNESS: ${(avg * 100).toFixed(0)}%
MOOD: ${mood}
EMPTY SPACES: ${emptySpaces.map((s) => `${s.x.toFixed(0)}%,${s.y.toFixed(0)}%`).join("; ") || "center-upper open area"}
BEST OPEN SPACE: ${bestSpace.x.toFixed(0)}% from left, ${bestSpace.y.toFixed(0)}% from top
TITLE COLORS: primary ${primary}, secondary ${secondary}, accent ${accent}
LAYOUT: ${layoutType}
EFFECT: ${effect}
TWO-TONE: ${colors.length >= 3 && words.length <= 4 ? "yes" : "no"}

Paint the title in that open space. Use the extracted colors, the ${layoutType} layout, and a ${effect} treatment that belongs to this painting. Keep every letter readable and inside the side margins.`;
}

async function buildVisualIntelligenceBrief(imageBuffer: Buffer, title: string, genre: string): Promise<string> {
  const pixels = await readPixels(imageBuffer);
  const colors = dominantColors(pixels, 40, 32, 5);
  const emptyAreas = findAnalyzerEmptyAreas(pixels);
  const focalPoints = findAnalyzerFocalPoints(pixels);
  const placement = chooseAnalyzerPlacement(emptyAreas, focalPoints);
  const contrastScore = (() => {
    let min = 255;
    let max = 0;
    for (let i = 0; i < pixels.data.length; i += 40) {
      const value = brightness(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]);
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    return (max - min) / 255;
  })();
  const imageStyle = contrastScore > 0.7 && colors.length >= 4
    ? "cinematic"
    : colors.length >= 5
      ? "painterly"
      : "photographic";
  const fontMap: Record<string, string> = {
    cinematic: "Cinzel",
    painterly: "Playfair Display",
    photographic: "Raleway",
  };
  const complexity = emptyAreas.length < 4 || title.split(/\s+/).length >= 5 ? "moderate" : "simple";
  const effect = complexity === "moderate" ? "metallic-gold" : "elegant-shadow";

  return `===== TITLE DESIGN SOURCE: client/src/lib/visual-intelligence.ts =====
VISUAL ANALYSIS OF ACTUAL COVER IMAGE

DOMINANT COLORS (USE THESE EXACT HEX CODES):
${colors.map((c, i) => `${i + 1}. ${c}`).join("\n")}

OPTIMAL PLACEMENT (based on empty space analysis):
- Position: ${placement.x.toFixed(1)}% from left, ${placement.y.toFixed(1)}% from top
- Available Area: ${placement.width.toFixed(1)}% wide × ${placement.height.toFixed(1)}% tall
- Recommended Position: ${placement.position}
- Place title HERE to avoid covering important focal points

IMAGE MOOD & STYLE:
- Style: ${imageStyle}
- Contrast: ${(contrastScore * 100).toFixed(0)}%

COMPLEXITY DECISION:
- Style Category: ${complexity}
- Recommended Font: ${fontMap[imageStyle] || "Playfair Display"}
- Recommended Effect: ${effect}

CRITICAL INSTRUCTION:
Use the EXACT colors extracted from the cover image above.
Place the title in the optimal empty space identified above.
Match the title style to the image's visual style, not just the genre.
Keep the title off faces and the main subject, and keep every letter inside the side margins.`;
}

export async function buildCoverTitleDesignBrief(options: {
  source: CoverTitleDesignSource;
  imageBuffer?: Buffer | null;
  title: string;
  genre: string;
  description?: string;
}): Promise<string> {
  const description = options.description || "";
  if (options.source === "content-studio") {
    return buildContentStudioBrief({
      imageBuffer: options.imageBuffer,
      title: options.title,
      genre: options.genre,
      description,
    });
  }
  if (!options.imageBuffer) {
    throw new Error("This title design experiment needs a cover image to analyze");
  }
  if (options.source === "title-perfection") {
    return buildTitlePerfectionBrief(options.imageBuffer, options.title, options.genre);
  }
  if (options.source === "visual-intelligence") {
    return buildVisualIntelligenceBrief(options.imageBuffer, options.title, options.genre);
  }
  return buildCoverImageAnalyzerBrief(options.imageBuffer, options.title, options.genre);
}
