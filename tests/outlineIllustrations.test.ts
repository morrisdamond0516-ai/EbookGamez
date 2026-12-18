import { describe, it, expect } from "vitest";
import {
  injectOutlineIllustrationSlots,
  insertIllustrationMarkerInChapter,
  parseOutlineIllustrationSlots,
  resolveChapterIllustrationPolicy,
} from "../shared/outlineIllustrations";
import { getIllustrationCapForGenre } from "../shared/activityBookContent";
import { checkIllustrationQuality } from "../server/contentStudio";

describe("parseOutlineIllustrationSlots", () => {
  it("parses # **Chapter N** educational outlines with body markers (not /m $ EOL trap)", () => {
    const outline = `# **Book Title**
# **Chapter 1 — Welcome**
## Learning Objectives
- Learn print concepts
[ILLUSTRATION: Classroom print concepts poster with left-to-right arrows]
## Practice
More text here.

# **Chapter 2 — Letters**
Intro text.
[ILLUSTRATION: Alphabet chart with uppercase and lowercase pairs]
[ILLUSTRATION: Handwriting formation strokes for letter A]
`;
    const slots = parseOutlineIllustrationSlots(outline);
    expect(slots.filter((s) => s.chapterNum === 1)).toHaveLength(1);
    expect(slots.filter((s) => s.chapterNum === 2)).toHaveLength(2);
    expect(slots.every((s) => s.chapterNum > 0)).toBe(true);
  });
});

describe("resolveChapterIllustrationPolicy & Quality Gate alignment", () => {
  it("defaults novels to 1 illustration per chapter when neither outline nor genre asks for more", () => {
    expect(getIllustrationCapForGenre("Fantasy")).toBe(1);
    expect(getIllustrationCapForGenre("Mystery / Thriller")).toBe(1);
    expect(getIllustrationCapForGenre("Children's Fiction")).toBe(1);
    expect(getIllustrationCapForGenre("Cookbooks")).toBe(4);
    expect(getIllustrationCapForGenre("Activity Books")).toBe(12);
    expect(getIllustrationCapForGenre("Planners")).toBe(0);

    const policy = resolveChapterIllustrationPolicy("Fantasy", null, 1);
    expect(policy.allowedMax).toBe(1);
    expect(policy.reason).toBe("default");
  });

  it("lets extra illustrations pass through the Quality Gate when the outline calls for them", () => {
    const outline = `## Chapter 1: Arrival
[ILLUSTRATION: Stormy harbor at dawn]

## Chapter 2: The Vault
[ILLUSTRATION: Iron vault door in candlelight]
[ILLUSTRATION: Brass astrolabe resting on velvet]
`;
    const ch2Policy = resolveChapterIllustrationPolicy("Fantasy", outline, 2);
    expect(ch2Policy.allowedMax).toBe(2);
    expect(ch2Policy.reason).toBe("outline");

    const filler = "The lantern swayed gently against the stone archway while the apprentice studied every carved groove along the cold floor and listened to the tide below the seawall.";
    const content = `## Chapter 1: Arrival
${filler}

[ILLUSTRATION: /objstore/illustrations/ch1.png]

${filler}

## Chapter 2: The Vault
${filler}

[ILLUSTRATION: /objstore/illustrations/ch2a.png]

${filler}

[ILLUSTRATION: /objstore/illustrations/ch2b.png]

${filler}
`;
    const chapters = [...content.matchAll(/##\s*Chapter\s+(\d+)/gi)];
    const quality = checkIllustrationQuality(content, chapters, "Fantasy", outline);
    expect(quality.hasBlockingIssues).toBe(false);
    expect(quality.issues).toEqual([]);
  });

  it("blocks extra illustrations in a novel chapter when neither the outline nor genre called for more", () => {
    const filler = "The lantern swayed gently against the stone archway while the apprentice studied every carved groove along the cold floor and listened to the tide below the seawall.";
    const content = `## Chapter 1: Arrival
${filler}

[ILLUSTRATION: /objstore/illustrations/ch1a.png]

${filler}

[ILLUSTRATION: /objstore/illustrations/ch1b.png]

${filler}
`;
    const chapters = [...content.matchAll(/##\s*Chapter\s+(\d+)/gi)];
    const quality = checkIllustrationQuality(content, chapters, "Fantasy", null);
    expect(quality.hasBlockingIssues).toBe(true);
    expect(quality.issues.some((i) => i.includes("Ch1 has 2 illustration(s), exceeding the default limit of 1"))).toBe(true);
  });

  it("blocks an unplanned illustration placed in a chapter the outline left unillustrated", () => {
    const outline = `## Chapter 1: Arrival
[ILLUSTRATION: Stormy harbor at dawn]

## Chapter 2: Quiet Crossing
No illustration in this chapter.
`;
    const filler = "The lantern swayed gently against the stone archway while the apprentice studied every carved groove along the cold floor and listened to the tide below the seawall.";
    const content = `## Chapter 1: Arrival
${filler}

[ILLUSTRATION: /objstore/illustrations/ch1.png]

## Chapter 2: Quiet Crossing
${filler}

[ILLUSTRATION: /objstore/illustrations/unplanned-ch2.png]
`;
    const chapters = [...content.matchAll(/##\s*Chapter\s+(\d+)/gi)];
    const quality = checkIllustrationQuality(content, chapters, "Fantasy", outline);
    expect(quality.hasBlockingIssues).toBe(true);
    expect(quality.issues.some((i) => i.includes("Ch2 has 1 illustration(s), exceeding the 0 specified by the outline"))).toBe(true);
  });

  it("allows multi-illustration visual genres to have multiple illustrations per chapter without an outline", () => {
    const filler = "Fold the dough gently from the outer edge toward the center, rotating the bowl a quarter turn each time until the surface feels smooth and elastic.";
    const content = `## Chapter 1: Sourdough Basics
${filler}

[ILLUSTRATION: /objstore/illustrations/step1.png]

${filler}

[ILLUSTRATION: /objstore/illustrations/step2.png]

${filler}
`;
    const chapters = [...content.matchAll(/##\s*Chapter\s+(\d+)/gi)];
    const quality = checkIllustrationQuality(content, chapters, "Cookbooks", null);
    expect(quality.hasBlockingIssues).toBe(false);
  });
});

describe("insertIllustrationMarkerInChapter", () => {
  it("keeps backup markers inside the target chapter even when the same phrase appears in Chapter 1", () => {
    const content = `## Chapter 1: Morning
She opened the brass locket. Then she stepped outside.

## Chapter 2: Evening
She opened the brass locket. A folded map slid into her palm.
`;
    const ch2Start = content.indexOf("## Chapter 2: Evening");
    const result = insertIllustrationMarkerInChapter(
      content,
      ch2Start,
      content.length,
      "She opened the brass locket.",
      "Close-up of a folded map sliding out of a brass locket",
    );

    expect(result.inserted).toBe(true);
    const ch1Part = result.content.slice(0, result.content.indexOf("## Chapter 2: Evening"));
    const ch2Part = result.content.slice(result.content.indexOf("## Chapter 2: Evening"));
    expect(ch1Part).not.toContain("[ILLUSTRATION:");
    expect(ch2Part).toContain("[ILLUSTRATION: Close-up of a folded map sliding out of a brass locket]");
  });

  it("inserts picture-book outline illustrations after all story lines instead of splitting dialogue from narration", () => {
    const content = `## Chapter 4: Page 4 — CHOO!
“CHOO!”
Popcorn pops from every branch!`;
    const slots = [
      { chapterNum: 4, description: "Joyful burst of white popcorn puffs", allowAdjacentWithNext: false },
    ];
    const result = injectOutlineIllustrationSlots(content, slots);
    expect(result.injected).toBe(1);
    const popcornIdx = result.content.indexOf("Popcorn pops from every branch!");
    const markerIdx = result.content.indexOf("[ILLUSTRATION: Joyful burst of white popcorn puffs]");
    expect(popcornIdx).toBeGreaterThan(-1);
    expect(markerIdx).toBeGreaterThan(popcornIdx);
  });
});
