import { describe, expect, it } from "vitest";
import { buildAiTitleOverlayPrompt } from "../server/contentStudio";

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
      expect(res.overlayPrompt).toContain(font);
      expect(res.overlayPrompt).toContain("OPEN-AREA PLACEMENT");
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
    expect(res.overlayPrompt).toContain("OPEN-AREA PLACEMENT");
    expect(res.overlayPrompt).not.toContain("40-60 pixels tall at most");
  });
});
