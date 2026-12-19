import { describe, expect, it } from "vitest";
import {
  parsePictureBookBackMatter,
  splitPictureBookBackMatter,
} from "@shared/childrensBookProfiles";
import {
  parseChapters,
  pictureBookTocChapters,
  preparePictureBookDistributionContent,
  sanitizeKdpMetadataText,
  validateEpubOpf,
} from "./epubGenerator";

describe("parseChapters (D2D-safe spine)", () => {
  it("keeps ## section headers and ### inside chapters (D2D-safe spine)", () => {
    const md = [
      "# Plumbing Fundamentals",
      "",
      "## About this Book",
      "",
      "Welcome.",
      "",
      "## Chapter 1: Safety",
      "",
      "Intro paragraph.",
      "",
      "## Learning Objectives",
      "",
      "You will learn PPE.",
      "",
      "### Zone 1: Heat",
      "",
      "Wear gloves.",
      "",
      "## Chapter 2: Tools",
      "",
      "Buy a wrench.",
    ].join("\n");
    const chapters = parseChapters(md);
    expect(chapters.map((c) => c.title)).toEqual([
      "About this Book",
      "Chapter 1: Safety",
      "Chapter 2: Tools",
    ]);
    expect(chapters[1].xhtml).toContain("<h2>Learning Objectives</h2>");
    expect(chapters[1].xhtml).toContain("<h3>Zone 1: Heat</h3>");
  });

  it("keeps body text that follows a chapter heading on the next line (picture books)", () => {
    const md = [
      "# My Tree Snows Popcorn",
      "",
      "---",
      "",
      "## Chapter 1: Page 1 — Tiny Tree!",
      "Pip finds a tiny Christmas tree.",
      "",
      "---",
      "",
      "## Chapter 2: Page 2 — Pat, Pat",
      "Pip pats the soft green tips.  ",
      "Pat, pat—bendy and tickly!",
    ].join("\n");
    const chapters = parseChapters(md);
    expect(chapters.map((c) => c.title)).toEqual([
      "Chapter 1: Page 1 — Tiny Tree!",
      "Chapter 2: Page 2 — Pat, Pat",
    ]);
    expect(chapters[0].xhtml).toContain("Pip finds a tiny Christmas tree.");
    expect(chapters[0].xhtml).not.toContain("scene-break");
    expect(chapters[1].xhtml).toContain("Pat, pat—bendy and tickly!");
  });

  it("picture-book pages match the reader: big text, art on own page, no heading or visible caption", () => {
    const md = [
      "## Chapter 4: Page 4 — CHOO!",
      "“CHOO!”  ",
      "Popcorn pops from every branch!",
      "",
      "[ILLUSTRATION: /objstore/illustrations/a.png | A joyful burst of popcorn]",
      "",
      "# For Grown-Ups",
      "",
      "Read it aloud.",
    ].join("\n");
    const map = new Map([["/objstore/illustrations/a.png", "illust-001.jpg"]]);
    const [page, backMatter] = parseChapters(md, map, { pictureBook: true });
    expect(page.title).toBe("CHOO!");
    expect(page.xhtml).toContain('class="pb-text"');
    expect(page.xhtml).toContain('<div class="pb-illustration"><img src="../images/illust-001.jpg" alt="A joyful burst of popcorn"/>');
    expect(page.xhtml).not.toContain("chapter-title");
    expect(page.xhtml).not.toContain('class="caption"');
    expect(backMatter.xhtml).toContain("chapter-title");
  });

  it("keeps only child activities in picture-book store manuscripts", () => {
    const md = [
      "## Chapter 1: Page 1 — Tiny Tree!",
      "Pip finds a tiny Christmas tree.",
      "",
      "## Chapter 2: Page 2 — Pat, Pat",
      "Pip pats the tree.",
      "",
      "## Chapter 3: Page 3 — Ah...",
      "Ah.",
      "",
      "## Chapter 4: Page 4 — CHOO!",
      "CHOO!",
      "",
      "# For Grown-Ups: Reading This Book Together",
      "Read together.",
      "",
      "# Count the Popcorn",
      "Count the puffs.",
      "",
      "# A Note From the Author",
      "Thank you.",
    ].join("\n");
    const prepared = preparePictureBookDistributionContent(md, "Children's Fiction", "Popcorn Tree");
    expect(prepared).toContain("# Count the Popcorn");
    expect(prepared).not.toContain("For Grown-Ups");
    expect(prepared).not.toContain("Note From the Author");
    expect(parsePictureBookBackMatter(splitPictureBookBackMatter(prepared).backMatter).length).toBeGreaterThanOrEqual(4);
  });

  it("lists The Story once in the picture-book store table of contents", () => {
    const md = [
      "## Chapter 1: Page 1 — Tiny Tree!",
      "Pip finds a tiny Christmas tree.",
      "",
      "## Chapter 2: Page 2 — Pat, Pat",
      "Pip pats the tree.",
      "",
      "# Count the Popcorn",
      "Count the puffs.",
    ].join("\n");
    const chapters = parseChapters(md, new Map(), { pictureBook: true });
    expect(pictureBookTocChapters(chapters).map((chapter) => chapter.title)).toEqual([
      "The Story",
      "Count the Popcorn",
    ]);
  });
});

describe("sanitizeKdpMetadataText", () => {
  it("strips writing-brief blocks from descriptions", () => {
    const raw =
      '---WRITING_BRIEF_START--- {"targetAudience":"secret"} ---WRITING_BRIEF_END--- A practical home plumbing guide for beginners.';
    expect(sanitizeKdpMetadataText(raw)).toBe(
      "A practical home plumbing guide for beginners.",
    );
  });
});

describe("NCX EPUB3 rules", () => {
  it("omits external DOCTYPE (epubcheck OPF-073 / D2D)", async () => {
    const fs = await import("fs");
    const src = fs.readFileSync("server/epubGenerator.ts", "utf8");
    expect(src).not.toMatch(/DOCTYPE ncx PUBLIC/);
    expect(src).toMatch(/epubcheck OPF-073/);
  });
});

describe("validateEpubOpf (KDP cover rules)", () => {
  it("passes with cover-image only (no HTML cover page)", () => {
    const opf = `
      <manifest>
        <item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
        <item id="ch001" href="chapters/ch001.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine>
        <itemref idref="ch001"/>
      </spine>`;
    expect(validateEpubOpf(opf)).toEqual([]);
  });

  it("fails when HTML cover.xhtml is present (Amazon forbids HTML cover page + cover image)", () => {
    const opf = `
      <manifest>
        <item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>
        <item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
      </manifest>
      <spine>
        <itemref idref="cover-page" linear="yes"/>
      </spine>`;
    const issues = validateEpubOpf(opf);
    expect(issues.some((i) => /HTML cover page/i.test(i))).toBe(true);
    expect(issues.some((i) => /spine/i.test(i))).toBe(true);
  });

  it("fails when cover-image properties are missing", () => {
    const opf = `
      <manifest>
        <item id="ch001" href="chapters/ch001.xhtml" media-type="application/xhtml+xml"/>
      </manifest>`;
    const issues = validateEpubOpf(opf);
    expect(issues.some((i) => /missing cover-image/i.test(i))).toBe(true);
  });
});
