import { describe, expect, it } from "vitest";
import { describeCoverTitleSource, titleSourceTag } from "../shared/coverTitleSource";

const ms = (iso: string) => Date.parse(iso);
const label = (coverUrl: string, extra: { coverStyleId?: string; createdAt?: string } = {}) =>
  describeCoverTitleSource({ coverUrl, ...extra }, {});

describe("describeCoverTitleSource", () => {
  it("numbers covers from a button record exactly", () => {
    const url = "/uploads/covers/ai-overlay-679-r-overlay-2026-02-22-subtitle-1798000000000.png";
    const source = describeCoverTitleSource({ coverUrl: url }, {
      [url]: { buttonLabel: "Replit Overlay #8", kind: "Title Overlay (Replit history)", promptId: "replit-overlay-2026-02-22-subtitle", createdAt: "2026-12-24T06:00:00Z" },
    });
    expect(source?.short).toBe("Overlay #8");
    expect(source?.exact).toBe(true);
  });

  it("numbers current-era buttons from their record", () => {
    const url = "/uploads/covers/ai-embed-5-1798000000000.png";
    const source = describeCoverTitleSource({ coverUrl: url }, {
      [url]: { buttonLabel: "Title Embed Sync — July 15, 2026", kind: "Title Embed", promptId: "embed-2026-07-15", createdAt: "2026-12-24T06:00:00Z" },
    });
    expect(source?.short).toBe("Embed #4");
  });

  it("reads Replit test-button file names without a record", () => {
    const source = label(`/uploads/covers/ai-embed-9-r-embed-2026-04-14-${ms("2026-12-24T06:00:00Z")}.png`);
    expect(source?.short).toBe("Embed #2");
    expect(source?.exact).toBe(true);
  });

  it("guesses older overlays from the file date", () => {
    expect(label(`/uploads/covers/ai-overlay-679-${ms("2026-03-31T18:00:00Z")}.png`)?.short).toBe("Overlay #8?");
    expect(label(`/uploads/covers/ai-overlay-1-${ms("2026-05-01T18:00:00Z")}.png`)?.short).toBe("Overlay #9?");
    expect(label(`/uploads/covers/ai-overlay-1-${ms("2026-09-01T18:00:00Z")}.png`)?.short).toBe("Overlay #10?");
    expect(label(`/uploads/covers/ai-retitle-1-${ms("2026-12-12T18:00:00Z")}.png`)?.short).toBe("Replace #1?");
  });

  it("draft 723 (Dec 21, 3:03 AM) points to the original December 17 overlay button", () => {
    const source = label("/uploads/covers/ai-overlay-723-1797851022953.png");
    expect(source?.short).toBe("Overlay #11?");
    expect(source?.detail).toContain("December 17 overlay, original");
  });

  it("edited dated buttons and the Dec 11 replace keep their own numbers", () => {
    const at = "2026-12-23T06:00:00Z";
    const rec = (promptId: string, kind = "Title Overlay") => ({ buttonLabel: "x", kind, promptId, createdAt: at });
    const url = "/uploads/covers/ai-overlay-1-1798000000000.png";
    expect(describeCoverTitleSource({ coverUrl: url }, { [url]: rec("overlay-pre-2026-12-17") })?.short).toBe("Overlay #12");
    expect(describeCoverTitleSource({ coverUrl: url }, { [url]: rec("overlay-2026-12-17") })?.short).toBe("Overlay #13");
    expect(describeCoverTitleSource({ coverUrl: url }, { [url]: rec("current") })?.short).toBe("Overlay #14");
    expect(describeCoverTitleSource({ coverUrl: url }, { [url]: rec("replace-2026-12-11") })?.short).toBe("Replace #1");
    expect(titleSourceTag("Overlay", "overlay-original-2026-12-17")).toBe("Overlay #11");
    expect(titleSourceTag("Embed", "embed-book-signature-2026-12-24")).toBe("Embed #7");
  });

  it("draft 145: Test D painted the title itself on Feb 12, before Title Embed Sync existed", () => {
    const source = label("/uploads/covers/ai-bg-test-style-d-1770876134130.png");
    expect(source?.short).toBe("Style Embed: Test D (Vivid Painterly Pro + title)");
    expect(source?.exact).toBe(true);
    expect(source?.detail).toContain("gpt-image-1");
  });

  it("classic 239 covers from February are style embeds", () => {
    expect(label(`/uploads/covers/ai-bg-classic-239-${ms("2026-02-10T18:00:00Z")}.png`)?.short).toBe("Style Embed: Classic 239");
  });

  it("no-text styles after Feb 17 point to Title Embed Sync", () => {
    expect(label(`/uploads/covers/ai-bg-cinematic-openai-${ms("2026-02-23T18:00:00Z")}.png`)?.short).toBe("Embed #1?");
  });

  it("July regenerated covers count as Title Embed Sync by date", () => {
    expect(label(`/uploads/covers/ai-bg-test-style-b-${ms("2026-07-11T18:00:00Z")}.png`)?.short).toBe("Embed #3?");
    expect(label(`/uploads/covers/ai-bg-dalle3-vivid-${ms("2026-07-20T18:00:00Z")}.png`)?.short).toBe("Embed #4?");
  });

  it("code-drawn style titles are labeled as code only before Title Embed Sync existed", () => {
    expect(label(`/uploads/covers/ai-bg-test-style-f-${ms("2026-02-09T18:00:00Z")}.png`)?.short).toBe("Code title: Test F (Two-Tone title bar)");
    expect(label(`/uploads/covers/ai-bg-test-style-f-${ms("2026-02-20T18:00:00Z")}.png`)?.short).toBe("Embed #1?");
    expect(label(`/uploads/covers/ai-bg-standalone-scenes-${ms("2026-05-21T18:00:00Z")}.png`)?.short).toBe("Embed #2?");
  });

  it("a dark Title Embed Sync frame makes the embed number certain", () => {
    const url = `/uploads/covers/ai-bg-standalone-scenes-${ms("2026-03-31T18:00:00Z")}.png`;
    const source = describeCoverTitleSource({ coverUrl: url }, {}, { [url]: { framed: true } });
    expect(source?.short).toBe("Embed #1");
    expect(source?.exact).toBe(true);
  });

  it("live-site copies use the saved cover style and the book date", () => {
    expect(label("/uploads/covers/draft-825.png", { coverStyleId: "test-style-b", createdAt: "2026-07-10T13:46:43Z" })?.short).toBe("Embed #3?");
  });

  it("labels the other cover makers", () => {
    expect(label("/uploads/covers/ai-cover-1700000000000.png")?.short).toBe("Code title: cover maker");
    expect(label("/uploads/covers/twotone-1770777777777-229.png")?.short).toBe("Code title: Two-Tone bar");
    expect(label("/uploads/covers/ebook-15-cover.png")?.short).toBe("Original launch cover");
    expect(label("/uploads/covers/classic-119.jpg")?.short).toBe("Classic book cover");
    expect(describeCoverTitleSource({ coverUrl: null }, {})).toBeNull();
  });
});
