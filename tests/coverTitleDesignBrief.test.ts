import { describe, expect, it } from "vitest";
import { createCanvas } from "canvas";
import { buildCoverTitleDesignBrief } from "../server/coverTitleDesignBrief";
import {
  COVER_TITLE_DESIGN_EXPERIMENTS,
  normalizeCoverTitleDesignSource,
  normalizeCoverTitlePaintPath,
} from "../shared/coverTitleDesignSource";

function sampleCover(): Buffer {
  const canvas = createCanvas(256, 256);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1a1208";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#f0c14b";
  ctx.beginPath();
  ctx.arc(128, 168, 46, 0, Math.PI * 2);
  ctx.fill();
  return canvas.toBuffer("image/png");
}

describe("cover title design experiments", () => {
  it("exposes two paint paths for each research source", () => {
    expect(COVER_TITLE_DESIGN_EXPERIMENTS).toHaveLength(8);
    expect(COVER_TITLE_DESIGN_EXPERIMENTS.filter((item) => item.paintPath === "overlay")).toHaveLength(4);
    expect(COVER_TITLE_DESIGN_EXPERIMENTS.filter((item) => item.paintPath === "embed")).toHaveLength(4);
    expect(normalizeCoverTitleDesignSource("title-perfection")).toBe("title-perfection");
    expect(normalizeCoverTitleDesignSource("nope")).toBeNull();
    expect(normalizeCoverTitlePaintPath("embed")).toBe("embed");
    expect(normalizeCoverTitlePaintPath("other")).toBe("overlay");
  });

  it("builds a cover-image-analyzer brief from the actual pixels", async () => {
    const brief = await buildCoverTitleDesignBrief({
      source: "cover-image-analyzer",
      imageBuffer: sampleCover(),
      title: "The Relief Trap",
      genre: "Self-Help",
    });
    expect(brief).toContain("client/src/lib/cover-image-analyzer.ts");
    expect(brief).toContain("OPTIMAL PLACEMENT");
    expect(brief).toContain("DOMINANT COLORS");
  });

  it("builds a title-perfection brief with open space and extracted colors", async () => {
    const brief = await buildCoverTitleDesignBrief({
      source: "title-perfection",
      imageBuffer: sampleCover(),
      title: "The Relief Trap",
      genre: "Self-Help",
    });
    expect(brief).toContain("client/src/lib/title-perfection-engine.ts");
    expect(brief).toContain("BEST OPEN SPACE");
    expect(brief).toContain("TITLE COLORS");
  });

  it("builds a content-studio brief from the font guide when no cover is available", async () => {
    const brief = await buildCoverTitleDesignBrief({
      source: "content-studio",
      title: "The Relief Trap",
      genre: "Self-Help",
    });
    expect(brief).toContain("server/contentStudio.ts");
    expect(brief).toContain("FONT GUIDE");
    expect(brief).toContain("PLACEMENT EXAMPLES");
  });

  it("builds a visual-intelligence brief with exact cover colors", async () => {
    const brief = await buildCoverTitleDesignBrief({
      source: "visual-intelligence",
      imageBuffer: sampleCover(),
      title: "The Relief Trap",
      genre: "Self-Help",
    });
    expect(brief).toContain("client/src/lib/visual-intelligence.ts");
    expect(brief).toContain("USE THESE EXACT HEX CODES");
    expect(brief).toContain("OPTIMAL PLACEMENT");
  });
});
