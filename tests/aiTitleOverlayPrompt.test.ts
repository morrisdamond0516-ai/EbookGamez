import { describe, expect, it } from "vitest";
import { buildAiTitleOverlayPrompt, buildCreativeTitleBrief, buildDecember17AiTitleOverlayPrompt, buildHistoricalAiTitleOverlayPrompt, buildHistoricalReplaceCoverTitlePrompt, buildReplaceCoverTitlePrompt, pickCoverTitleFont, resolveCoverTitleOverlaySource, splitCoverTitle, wrapOverlayPromptForTitledCover } from "../server/contentStudio";
import { hasCleanCoverBackground, isCleanCoverBackgroundUrl } from "../shared/coverTitleBackground";

describe("buildAiTitleOverlayPrompt", () => {
  it("scales pixel and coverage targets proportionally across the slider without hardcoded tiny caps", () => {
    const font = "ornate gold serif lettering with subtle metallic sheen";
    const small = buildAiTitleOverlayPrompt({
      mainTitle: "My Tree Snows Popcorn",
      subtitle: "for Christmas!",
      mode: "full-shrink",
      titleSizePercent: 40,
      selectedFont: font,
    });
    const normal = buildAiTitleOverlayPrompt({
      mainTitle: "My Tree Snows Popcorn",
      subtitle: "for Christmas!",
      mode: "full-shrink",
      titleSizePercent: 100,
      selectedFont: font,
    });
    const large = buildAiTitleOverlayPrompt({
      mainTitle: "My Tree Snows Popcorn",
      subtitle: "for Christmas!",
      mode: "full-shrink",
      titleSizePercent: 130,
      selectedFont: font,
    });
    const xl = buildAiTitleOverlayPrompt({
      mainTitle: "My Tree Snows Popcorn",
      subtitle: "for Christmas!",
      mode: "full-shrink",
      titleSizePercent: 150,
      selectedFont: font,
    });

    for (const res of [small, normal, large, xl]) {
      expect(res.overlayPrompt).toContain("COVER-WISE TITLE DESIGN");
      expect(res.overlayPrompt).toContain("TITLE EMBED PLACEMENT");
      expect(res.overlayPrompt).toContain("inside the left and right side panels");
      expect(res.overlayPrompt).not.toContain("40-60 pixels tall at most");
      expect(res.overlayPrompt).not.toContain("If in doubt, go smaller");
    }

    expect(small.overlayPrompt).toContain("30-42 pixels tall");
    expect(normal.overlayPrompt).toContain("76-104 pixels tall");
    expect(large.overlayPrompt).toContain("99-135 pixels tall");
    expect(xl.overlayPrompt).toContain("114-156 pixels tall");
    expect(large.overlayPrompt).toContain("EXTRA-LARGE COMMANDING DISPLAY (130%)");
  });

  it("applies bookstore-prominent default sizing and open-area placement for standalone AI Title Overlay", () => {
    const res = buildAiTitleOverlayPrompt({
      mainTitle: "It's Snowing Snacks!",
      selectedFont: "glowing ethereal script with soft light emanating from letters",
    });

    expect(res.sizePercent).toBe(100);
    expect(res.shortTitle).toBe("It's Snowing Snacks!");
    expect(res.overlayPrompt).toContain("BOOKSTORE HEADLINE (100%)");
    expect(res.overlayPrompt).toContain("76-104 pixels tall");
    expect(res.overlayPrompt).toContain("TITLE EMBED PLACEMENT");
    expect(res.overlayPrompt).toContain("Do not pin every title to the top edge");
    expect(res.overlayPrompt).toContain("do not place the title at the extreme top edge");
    expect(res.overlayPrompt).toContain("at least 10% empty space on the left and right edges");
    expect(res.overlayPrompt).toContain("Do not stretch, widen, or space the letters out");
    expect(res.overlayPrompt).toContain("Choose the font, color, texture, and effects that complement the artwork");
    expect(res.overlayPrompt).not.toContain("40-60 pixels tall at most");
  });

  it("asks full-title overlay to design placement for each cover instead of one stacked template", () => {
    const res = buildAiTitleOverlayPrompt({
      mainTitle: "My Tree Snows Popcorn",
      subtitle: "for Christmas!",
      mode: "full-shrink",
      selectedFont: "elegant calligraphic brushstroke lettering",
    });

    expect(res.shortTitle).toBe("My Tree Snows Popcorn: for Christmas!");
    expect(res.overlayPrompt).toContain("beautiful, bookstore-quality title");
    expect(res.overlayPrompt).toContain("DESIGN THIS TITLE FOR THIS COVER");
    expect(res.overlayPrompt).toContain("main title high and extended title low");
    expect(res.overlayPrompt).toContain("TITLE EMBED PLACEMENT");
    expect(res.overlayPrompt).not.toContain("Place it cleanly BELOW the main title");
  });
});

describe("creative overlay brief (Overlay #15)", () => {
  it("asks for varied sizes, colors and placement with the genre and keeps thumbnail rules", () => {
    const brief = buildCreativeTitleBrief(900001, "Fantasy");
    expect(brief).toContain("SIZE");
    expect(brief).toContain("COLORATION");
    expect(brief).toContain("PLACEMENT");
    expect(brief).toContain("(Fantasy)");
    expect(brief).toContain("Spell every word exactly");
    expect(brief).toContain("side panels");
  });

  it("never suggests the same layout twice in a row for one draft", () => {
    const layoutOf = (brief: string) => brief.match(/Try this layout first if it suits the art: ([^:]+):/)?.[1];
    let previous = layoutOf(buildCreativeTitleBrief(900002, "Romance"));
    for (let i = 0; i < 25; i++) {
      const next = layoutOf(buildCreativeTitleBrief(900002, "Romance"));
      expect(next).toBeTruthy();
      expect(next).not.toBe(previous);
      previous = next;
    }
  });
});

describe("art study overlay (Overlay #16)", () => {
  it("leaves the #15 brief without art-study wording", () => {
    const brief = buildCreativeTitleBrief(900003, "Fantasy");
    expect(brief).not.toContain("ART COLOR STUDY");
    expect(brief).not.toContain("TYPOGRAPHY STUDY");
    expect(brief).toContain("Lettering should signal the genre (Fantasy)");
  });

  it("measures colors from the art and picks readable title colors per area", async () => {
    const { createCanvas } = await import("canvas");
    const { measureArtColors, contrastRatio } = await import("../server/creativeTitleArtStudy");
    const canvas = createCanvas(200, 300);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0B1A3A";
    ctx.fillRect(0, 0, 200, 150);
    ctx.fillStyle = "#E8D9B5";
    ctx.fillRect(0, 150, 200, 150);
    ctx.fillStyle = "#C0392B";
    ctx.fillRect(80, 120, 40, 60);
    const study = await measureArtColors(canvas.toBuffer("image/png"));
    expect(study.palette.length).toBeGreaterThanOrEqual(2);
    const top = study.bands.find((b) => b.band === "top")!;
    const bottom = study.bands.find((b) => b.band === "bottom")!;
    expect(top.tone).toBe("dark");
    expect(bottom.tone).toBe("light");
    const rgb = (h: string) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
    expect(contrastRatio(rgb(top.titleHex), rgb(top.averageHex))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(rgb(bottom.titleHex), rgb(bottom.averageHex))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("composition overlay (Overlay #17)", () => {
  it("breaks titles into short lines with small words starting the next line", async () => {
    const { breakTitleLines } = await import("../server/titleCompositionPlan");
    const lines = breakTitleLines("The Philosophy of Artificial Intelligence");
    expect(lines.map((l) => l.text).join(" ")).toBe("The Philosophy of Artificial Intelligence");
    expect(lines[0]).toEqual({ text: "The", role: "small" });
    expect(lines.some((l) => l.text.startsWith("of "))).toBe(true);
    expect(lines.every((l) => l.text.length <= 16)).toBe(true);
  });

  it("sizes letters so the longest line fits inside the planned box", async () => {
    const { breakTitleLines, fitLinePx } = await import("../server/titleCompositionPlan");
    const box = { x: 20, y: 40, w: 50, h: 30 };
    const lines = breakTitleLines("Warm Voice, Slow Words");
    const sizes = fitLinePx(lines, box);
    const boxPx = 0.5 * 1024;
    lines.forEach((line, i) => {
      expect(line.text.length * sizes[i] * 0.68).toBeLessThanOrEqual(boxPx + 1);
    });
    const totalHeight = sizes.reduce((sum, px) => sum + px * 1.18, 0);
    expect(totalHeight).toBeLessThanOrEqual(0.3 * 1024 + 1);
  });

  it("keeps the title lane clear of faces and focal objects", async () => {
    const { freeLane } = await import("../server/titleCompositionPlan");
    const panel = { x: 0, y: 0, w: 100, h: 100 };
    const safe = { x: 12, y: 7, w: 76, h: 86 };
    const cups = { x: 20, y: 52, w: 60, h: 28 };
    const lane = freeLane({ x: 18, y: 55, w: 64, h: 35 }, [cups], safe, panel)!;
    expect(lane.y).toBeGreaterThanOrEqual(cups.y + cups.h);
    expect(lane.y + lane.h).toBeLessThanOrEqual(93.01);
    const upper = freeLane({ x: 18, y: 10, w: 64, h: 30 }, [cups], safe, panel)!;
    expect(upper.y + upper.h).toBeLessThanOrEqual(cups.y);
  });

  it("breaks an extended title into a few readable lines, not one word per line", async () => {
    const { breakTitleLines } = await import("../server/titleCompositionPlan");
    const lines = breakTitleLines("Scripts and Rituals for Couples in Conflict", 24, "sub");
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.every((l) => l.role === "sub")).toBe(true);
    expect(lines.map((l) => l.text).join(" ")).toBe("Scripts and Rituals for Couples in Conflict");
  });

  it("grows a cramped box instead of shrinking letters below thumbnail size, and stays in the safe area", async () => {
    const { breakTitleLines, sizeBlock } = await import("../server/titleCompositionPlan");
    const panel = { x: 0, y: 0, w: 100, h: 100 };
    const safe = { x: 12, y: 7, w: 76, h: 86 };
    const lines = breakTitleLines("Love Is Not Unlimited Access", 9);
    const result = sizeBlock(lines, [], "Love Is Not Unlimited Access", { x: 12, y: 7, w: 40, h: 20 }, safe, panel, 40);
    expect(Math.max(...result.px)).toBeGreaterThanOrEqual(72);
    expect(result.box.x).toBeGreaterThanOrEqual(12);
    expect(result.box.x + result.box.w).toBeLessThanOrEqual(88);
    expect(result.box.w).toBeLessThanOrEqual(64);
    expect(result.titleLines.map((l) => l.text).join(" ")).toBe("Love Is Not Unlimited Access");
  });

  it("writes the plan as a pixel box with a safe area and override wording", async () => {
    const { formatCompositionBrief } = await import("../server/titleCompositionPlan");
    const brief = formatCompositionBrief({
      source: "vision",
      panel: { x: 0, y: 0, w: 100, h: 100 },
      safe: { x: 12, y: 7, w: 76, h: 86 },
      zone: "lower-middle",
      pocket: "dark path in front of the house",
      behind: "the dirt path",
      avoid: "face",
      align: "center",
      titleBox: { x: 20, y: 55, w: 60, h: 25 },
      subtitleBox: null,
      titleLines: [{ text: "The", role: "small" }, { text: "Glass Between", role: "hero" }, { text: "Us", role: "hero" }],
      subtitleLines: [],
      linePx: [40, 80, 80],
      subtitleLinePx: [],
      reasoning: "",
    });
    expect(brief).toContain("overrides any earlier size, width, line-break or placement targets");
    expect(brief).toContain("x 205-819 px, y 563-819 px");
    expect(brief).toContain("SAFE AREA");
    expect(brief).toContain('"Glass Between" — HERO word(s), large, about 80px tall');
    expect(brief).toContain("never over: face");
  });
});

describe("design concepts overlay (Overlay #18)", () => {
  const concept = (name: string, category: string, typeface: string, zone: string, treatment: string, score = 8) =>
    ({ name, category, typeface, subtitleTypeface: "", treatment, interaction: "", colorPlan: "", zone, score, why: "" });

  it("picks a design that differs from the one this cover got last time", async () => {
    const { rankConcepts } = await import("../server/titleDesignConcepts");
    const concepts = [
      concept("Neon Signal", "techno-futuristic", "Orbitron Bold caps", "middle", "glowing cyan edge light", 9),
      concept("Iron Gothic", "blackletter-gothic", "UnifrakturMaguntia", "upper-middle", "cold pewter carved into the fog", 8),
      concept("Street Stencil", "stencil-industrial", "Stardos Stencil", "lower-middle", "spray-painted on wet brick", 7),
    ];
    const history = [{ at: "", name: "Neon", category: "techno-futuristic", typeface: "Orbitron Bold All Caps", zone: "middle", treatment: "glowing cyan edge light" }];
    for (let i = 0; i < 20; i++) {
      expect(rankConcepts(concepts, history)[0]).not.toBe(0);
    }
  });

  it("uses the art director's favorite when the cover has no history", async () => {
    const { rankConcepts } = await import("../server/titleDesignConcepts");
    const concepts = [
      concept("A", "classic-serif", "Garamond", "lower", "letterpress", 9),
      concept("B", "art-deco", "Broadway", "upper", "brass inlay", 6),
    ];
    expect(rankConcepts(concepts, [], () => 0)[0]).toBe(0);
  });
});

describe("signature blend overlay (Overlay #19)", () => {
  it("keeps a long extended title on 2-3 readable lines instead of one thin strip", async () => {
    const { breakStrongSubtitle } = await import("../server/titleCompositionPlan");
    const lines = breakStrongSubtitle("How Sleep, Stress, and Fuel Shape Your Health");
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.map((l) => l.text).join(" ")).toBe("How Sleep, Stress, and Fuel Shape Your Health");
    expect(lines.every((l) => l.role === "sub-strong")).toBe(true);
  });

  it("never puts the extended title above the main title or at the top of the book", async () => {
    const sharp = (await import("sharp")).default;
    const { buildPlanFromRaw } = await import("../server/titleCompositionPlan");
    const imageBuffer = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: { r: 120, g: 110, b: 100 } } }).png().toBuffer();
    const plan = await buildPlanFromRaw({
      draftId: -235,
      imageBuffer,
      mainTitle: "The Three Weather Systems",
      subtitle: "How Sleep, Stress, and Fuel Shape Your Health",
      keepChoice: true,
      strongSubtitle: true,
      raw: {
        artPanel: { x: 0, y: 0, w: 100, h: 100 },
        avoid: [],
        pockets: [{ x: 20, y: 62, w: 60, h: 22, score: 9, why: "rock" }, { x: 18, y: 8, w: 64, h: 18, score: 0, why: "sky" }],
        choice: 0,
        layout: "split",
        subtitlePocket: 1,
      },
    });
    if (plan.subtitleBox) {
      expect(plan.subtitleBox.y).toBeGreaterThanOrEqual(plan.titleBox.y + plan.titleBox.h - 0.5);
    }
    expect(plan.subtitleBox?.y ?? plan.titleBox.y).toBeGreaterThan(30);
  });

  it("can place a title beside a standing figure instead of being forced to the top", async () => {
    const { freeSideLane, freeLane } = await import("../server/titleCompositionPlan");
    const panel = { x: 0, y: 0, w: 100, h: 100 };
    const safe = { x: 12, y: 7, w: 76, h: 86 };
    const figure = { x: 24, y: 22, w: 20, h: 70 };
    const besideFigure = { x: 52, y: 40, w: 34, h: 30 };
    const wide = freeLane(besideFigure, [figure], safe, panel);
    expect(wide && wide.y + wide.h).toBeLessThanOrEqual(22);
    const side = freeSideLane(besideFigure, [figure], safe, panel)!;
    expect(side.x).toBeGreaterThanOrEqual(figure.x + figure.w);
    expect(side.y).toBeLessThan(besideFigure.y + besideFigure.h);
    expect(side.y + side.h).toBeGreaterThan(besideFigure.y);
  });

  it("steers away from the style the last few books got", async () => {
    const { rankConcepts } = await import("../server/titleDesignConcepts");
    const concept = (name: string, category: string, score: number) =>
      ({ name, category, typeface: name, subtitleTypeface: "", treatment: "", interaction: "", colorPlan: "", zone: "middle", score, why: "" });
    const concepts = [concept("Ink Script", "brush-hand-lettered", 9), concept("Deco", "art-deco", 8)];
    const otherBooks = [
      { at: "", name: "a", category: "brush-hand-lettered", typeface: "x", zone: "lower", treatment: "", style: "signature" as const },
      { at: "", name: "b", category: "brush-hand-lettered", typeface: "y", zone: "upper", treatment: "", style: "signature" as const },
    ];
    expect(rankConcepts(concepts, [], () => 0)[0]).toBe(0);
    expect(rankConcepts(concepts, [], () => 0, otherBooks)[0]).toBe(1);
  });

  it("offers the Dec 21 lettering styles and #15 research as one library", async () => {
    const { buildSignatureStyleLibrary } = await import("../server/contentStudio");
    const library = buildSignatureStyleLibrary();
    expect(library).toContain("elegant calligraphic brushstroke lettering");
    expect(library).toContain("WORD-EMPHASIS STACK");
    expect(library).toContain("Blend several hues");
  });

  it("remembers 275's blended calligraphy as owner taste", async () => {
    const { readLikedTitleDesigns } = await import("../server/titleDesignConcepts");
    expect(readLikedTitleDesigns().some((l) => l.draftId === 275)).toBe(true);
  });

  it("paints from a short prompt: the design, the plan and hard limits, without the #14 rules", async () => {
    const { buildSignatureTitlePrompt } = await import("../server/titleDesignConcepts");
    const design = {
      concept: { name: "Smoke Ink", category: "brush-hand-lettered", typeface: "calligraphic brush script", subtitleTypeface: "", treatment: "iridescent strokes", interaction: "lit by the smoke", colorPlan: "orange to teal blend", zone: "middle", score: 9, why: "matches the smoke", ingredients: "calligraphic brushstroke + gradient color" },
      artStudy: { medium: "oil painting", lightSources: "colored smoke", materials: "clay pots", mood: "mystical" },
      alternatives: [],
      plan: {} as any,
    };
    const prompt = buildSignatureTitlePrompt({ mainTitle: "When the Inkwells Smoke", subtitle: "", titledCover: true, design, compositionBrief: "TITLE COMPOSITION PLAN (test)" });
    expect(prompt).toContain('"When", "the", "Inkwells", "Smoke"');
    expect(prompt).toContain("remove ALL of the old title lettering");
    expect(prompt).toContain("blending calligraphic brushstroke + gradient color");
    expect(prompt).toContain("TITLE COMPOSITION PLAN (test)");
    expect(prompt).not.toContain("TITLE EMBED PLACEMENT");
    expect(prompt).not.toContain("Keep the palette to 2-3 colors");
  });
});

describe("book signature overlay (Overlay #20, variant of #19)", () => {
  const design = {
    concept: { name: "Ledger", category: "carved-capitals", typeface: "Cinzel", subtitleTypeface: "", treatment: "carved sign", interaction: "hangs over the market", colorPlan: "lamp gold", zone: "upper-middle", score: 9, why: "trust", expresses: "a promise kept in public" },
    artStudy: { medium: "oil", lightSources: "lamps", materials: "wood", mood: "warm" },
    alternatives: [],
    plan: {} as any,
  };

  it("keeps every title line on one centered axis only in #20", async () => {
    const { buildSignatureTitlePrompt } = await import("../server/titleDesignConcepts");
    const base = { mainTitle: "The Founder's Trust Ledger", subtitle: "", titledCover: false, design, compositionBrief: "PLAN" };
    expect(buildSignatureTitlePrompt({ ...base, centered: true })).toContain("never pushed off to the left side");
    expect(buildSignatureTitlePrompt(base)).not.toContain("never pushed off to the left side");
    expect(buildSignatureTitlePrompt(base)).toContain("a promise kept in public");
  });

  it("gives the art director the book's concept, description and outline", async () => {
    const { buildBookConceptForTitle } = await import("../server/contentStudio");
    const text = buildBookConceptForTitle({
      title: "The Founder's Trust Ledger",
      topic: "How founders keep promises while adapting",
      description: "A practical guide. ---QUALITY_DEFERRAL--- fix later",
      outline: `Chapter 1: The first promise. ${"word ".repeat(600)}`,
      genre: "Business",
    });
    expect(text).toContain("Genre: Business.");
    expect(text).toContain("Concept: How founders keep promises");
    expect(text).toContain("Outline (start): Chapter 1: The first promise.");
    expect(text).not.toContain("QUALITY_DEFERRAL");
    expect(text.length).toBeLessThan(2700);
  });
});

describe("extended cover titles", () => {
  it("splits a colon title into a main title and extended subtitle", () => {
    expect(splitCoverTitle("Brain Arena: An Adult Puzzle Workout from Warm-Up to Expert")).toEqual({
      mainTitle: "Brain Arena",
      subtitle: "An Adult Puzzle Workout from Warm-Up to Expert",
    });
  });

  it("paints the extended title on the first cover-title replace", () => {
    const res = buildReplaceCoverTitlePrompt("The Footprint Code: A Dinosaur Mystery Activity Book");
    expect(res.paintedTitle).toBe("The Footprint Code: A Dinosaur Mystery Activity Book");
    expect(res.prompt).toContain("The Footprint Code: A Dinosaur Mystery Activity Book");
    expect(res.prompt).toContain("MAIN TITLE: \"The Footprint Code\"");
    expect(res.prompt).toContain("EXTENDED TITLE: \"A Dinosaur Mystery Activity Book\"");
    expect(res.prompt).toContain("DESIGN THIS TITLE FOR THIS COVER");
    expect(res.prompt).toContain("TITLE EMBED PLACEMENT");
    expect(res.prompt).toContain("beautiful, bookstore-quality title");
    expect(res.prompt).toContain("TITLE SIZE TARGET (100%)");
    expect(res.prompt).toContain("Completely remove ALL of the old title lettering");
    expect(res.prompt).toContain("Do not copy the old title's position");
  });

  it("puts the requested title size into the replace prompt", () => {
    const small = buildReplaceCoverTitlePrompt("Brain Arena: An Adult Puzzle Workout from Warm-Up to Expert", 50, "glowing ethereal script with soft light emanating from letters");
    const large = buildReplaceCoverTitlePrompt("Brain Arena: An Adult Puzzle Workout from Warm-Up to Expert", 140, "gothic blackletter with thorny vine embellishments");
    expect(small.prompt).toContain("COVER-WISE TITLE DESIGN");
    expect(large.prompt).toContain("Choose lettering that complements this cover");
    expect(small.prompt).toContain("TITLE SIZE TARGET (50%)");
    expect(small.prompt).toContain("DELICATE & SMALL (50%)");
    expect(large.prompt).toContain("TITLE SIZE TARGET (140%)");
    expect(large.prompt).toContain("EXTRA-LARGE COMMANDING DISPLAY (140%)");
    expect(small.prompt).toContain("TITLE EMBED PLACEMENT");
    expect(small.prompt).toContain("VISIBILITY & ENHANCEMENT");
    expect(small.prompt).toContain("Keep the requested title size");
    expect(small.prompt).not.toContain("make the letters slightly smaller");
  });
});

describe("dated cover-title code versions", () => {
  const font = "ornate gold serif lettering with subtle metallic sheen";

  it("keeps June 26 centered overlay placement and paints a readable bookstore title", () => {
    const historical = buildHistoricalAiTitleOverlayPrompt({
      mainTitle: "The Pages Marin Never Drew",
      selectedFont: font,
    });
    const viaEra = buildAiTitleOverlayPrompt({
      mainTitle: "The Pages Marin Never Drew",
      selectedFont: font,
      overlayEra: "overlay-pre-2026-12-17",
    });
    const oldJulyAlias = buildAiTitleOverlayPrompt({
      mainTitle: "The Pages Marin Never Drew",
      selectedFont: font,
      overlayEra: "pre-2026-07-15" as any,
    });

    expect(viaEra.overlayPrompt).toBe(historical.overlayPrompt);
    expect(oldJulyAlias.overlayPrompt).toBe(historical.overlayPrompt);
    expect(viaEra.overlayPrompt).toContain("placed in the CENTER of the image");
    expect(viaEra.overlayPrompt).toContain("76-104 pixels tall");
    expect(viaEra.overlayPrompt).toContain("BOOKSTORE HEADLINE (100%)");
    expect(viaEra.overlayPrompt).toContain("COVER-WISE TITLE DESIGN");
    expect(viaEra.overlayPrompt).toContain("inside the left and right side panels");
    expect(viaEra.overlayPrompt).not.toContain("40-60 pixels tall at most");
    expect(viaEra.overlayPrompt).not.toContain("If in doubt, go smaller");
    expect(viaEra.overlayPrompt).not.toContain("TITLE EMBED PLACEMENT");
    expect(viaEra.overlayPrompt).not.toContain("OPEN-AREA PLACEMENT");
  });

  it("uses the December 17 open-area overlay prompt", () => {
    const december = buildDecember17AiTitleOverlayPrompt({
      mainTitle: "The Pages Marin Never Drew",
      selectedFont: font,
    });
    const viaEra = buildAiTitleOverlayPrompt({
      mainTitle: "The Pages Marin Never Drew",
      selectedFont: font,
      overlayEra: "overlay-2026-12-17",
    });
    expect(viaEra.overlayPrompt).toBe(december.overlayPrompt);
    expect(viaEra.overlayPrompt).toContain("OPEN-AREA PLACEMENT");
    expect(viaEra.overlayPrompt).toContain("BOOKSTORE HEADLINE (100%)");
    expect(viaEra.overlayPrompt).toContain("COVER-WISE TITLE DESIGN");
    expect(viaEra.overlayPrompt).toContain("at least 10% margin from the left and right edges");
    expect(viaEra.overlayPrompt).not.toContain("TITLE EMBED PLACEMENT");
    expect(viaEra.overlayPrompt).not.toContain("placed in the CENTER of the image");
  });

  it("keeps the December 11 replace prompt painting the main title in the same place and size", () => {
    const historical = buildHistoricalReplaceCoverTitlePrompt("The Pages Marin Never Drew");
    const viaEra = buildReplaceCoverTitlePrompt("The Pages Marin Never Drew", 150, font, "replace-2026-12-11");
    expect(viaEra.prompt).toBe(historical.prompt);
    expect(viaEra.paintedTitle).toBe("The Pages Marin Never Drew");
    expect(viaEra.prompt).toContain("same place, with the same size, lettering style and color treatment");
    expect(viaEra.prompt).not.toContain("TITLE SIZE TARGET");
    expect(viaEra.prompt).not.toContain("TITLE EMBED PLACEMENT");
  });

  it("lets the title size bar change the June 26 overlay size", () => {
    const large = buildAiTitleOverlayPrompt({
      mainTitle: "The Pages Marin Never Drew",
      selectedFont: font,
      overlayEra: "overlay-pre-2026-12-17",
      titleSizePercent: 150,
    });
    expect(large.sizePercent).toBe(150);
    expect(large.overlayPrompt).toContain("TITLE SIZE TARGET (150%)");
    expect(large.overlayPrompt).toContain("114-156 pixels tall");
    expect(large.overlayPrompt).not.toContain("40-60 pixels tall at most");
  });
});

describe("clean overlay background", () => {
  it("treats only untitled background files as a clean overlay base", () => {
    expect(isCleanCoverBackgroundUrl("/uploads/covers/ai-bg-1770871067753.png")).toBe(true);
    expect(isCleanCoverBackgroundUrl("/uploads/covers/bg-677-1770871067753.png")).toBe(true);
    expect(isCleanCoverBackgroundUrl("/uploads/covers/ai-overlay-677-1774973779062.png")).toBe(false);
    expect(isCleanCoverBackgroundUrl("/uploads/covers/ai-embed-690-1797926207989.png")).toBe(false);
    expect(hasCleanCoverBackground({ backgroundUrl: "/uploads/covers/ai-overlay-677-1774973779062.png" })).toBe(false);
  });

  it("does not use a titled cover stored as backgroundUrl for overlay", () => {
    const source = resolveCoverTitleOverlaySource({
      coverUrl: "/uploads/covers/ai-overlay-677-1797926784027.png",
      backgroundUrl: "/uploads/covers/ai-overlay-677-1774973779062.png",
    });
    expect(source.clean).toBe(false);
    expect(source.url).toBe("/uploads/covers/ai-overlay-677-1797926784027.png");
  });

  it("uses a real clean background when one is saved", () => {
    const source = resolveCoverTitleOverlaySource({
      coverUrl: "/uploads/covers/ai-overlay-677-1797926784027.png",
      backgroundUrl: "/uploads/covers/ai-bg-1770871067753.png",
    });
    expect(source.clean).toBe(true);
    expect(source.url).toBe("/uploads/covers/ai-bg-1770871067753.png");
  });

  it("tells overlay to remove leftover title lettering before painting a new title", () => {
    const wrapped = wrapOverlayPromptForTitledCover("ONLY add the title");
    expect(wrapped).toContain("Completely remove ALL of the old title lettering");
    expect(wrapped).toContain("clean artwork with no leftover title words");
    expect(wrapped).toContain("ONLY add the title");
  });

  it("forces a new lettering style on the next overlay of a titled cover", () => {
    const previousFont = "luminous crystal-like lettering refracting prismatic light";
    const nextFont = pickCoverTitleFont(previousFont);
    expect(nextFont).not.toBe(previousFont);
    const wrapped = wrapOverlayPromptForTitledCover(
      `TITLE: "The Bench Question" in ${nextFont}.`,
      nextFont,
      previousFont,
    );
    expect(wrapped).toContain("COVER-WISE TITLE DESIGN");
    expect(wrapped).toContain(previousFont);
    expect(wrapped).toContain("complement the artwork");
    expect(wrapped).toContain("inside the left and right side panels");
    expect(wrapped).toContain("Do not restyle, resize, recolor, or keep the old letters in place");
  });
});

describe("buildReplaceCoverTitlePrompt full-title default", () => {
  it("includes every word of a full title and does not copy the old title position", () => {
    const { paintedTitle, prompt } = buildReplaceCoverTitlePrompt(
      "The Loneliness Epidemic: Why We're More Connected and More Alone Than Ever",
      110,
      "bold serif",
      "current",
    );

    expect(paintedTitle).toBe("The Loneliness Epidemic: Why We're More Connected and More Alone Than Ever");
    expect(prompt).toContain("The Loneliness Epidemic");
    expect(prompt).toContain("Why We're More Connected and More Alone Than Ever");
    expect(prompt).toContain("Do not copy the old title's position");
  });

  it("only omits the subtitle when main-title-only mode is explicitly chosen", () => {
    const { paintedTitle, prompt } = buildReplaceCoverTitlePrompt(
      "A Complete Book Title: With Its Subtitle",
      100,
      "bold serif",
      "current",
      { mode: "main-only", customMainTitle: "A Complete Book Title" },
    );

    expect(paintedTitle).toBe("A Complete Book Title");
    expect(prompt).not.toContain("With Its Subtitle");
  });

  it("does not invent an Untitled subtitle when the title has no subtitle", () => {
    const { paintedTitle, prompt } = buildReplaceCoverTitlePrompt("A Complete Standalone Title", 100, "bold serif", "current");

    expect(paintedTitle).toBe("A Complete Standalone Title");
    expect(prompt).not.toContain("Untitled");
  });
});
