import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  splitIntoPages,
  isUnderfilledPage,
  mergeUnderfilledPages,
  densifySchoolbookPages,
  densifyProsePages,
  MIN_PAGE_TEXT_WORDS,
  MAX_VISUAL_LINES,
  NOVEL_BOTTOM_SLACK_LINES,
  LOCKED_READER_PAGINATION_SPEC,
  getReaderLayoutPreset,
  pageVisualLines,
} from "../shared/readerPageSplit";

describe("readerPageSplit underfilled pages", () => {
  it("merges a one-sentence page into the following page when height allows", () => {
    const text = [
      "This is a complete instructional paragraph that explains the concept clearly for the student and parent.",
      "",
      "Short leftover.",
      "",
      "Here comes another full teaching paragraph with enough words to fill meaningful space on the shared page after the merge.",
      "It continues with a second sentence so the page has real density.",
    ].join("\n");

    const pages = splitIntoPages(text, 0, { smallIllustrations: true, mergeUnderfilled: true });
    const thin = pages.filter((p) => isUnderfilledPage(p, true, MAX_VISUAL_LINES));
    expect(thin.length).toBe(0);
    expect(pages.some((p) => p.join(" ").includes("Short leftover."))).toBe(true);
  });

  it("keeps figure + following lesson text on the same schoolbook page when it fits", () => {
    const text = [
      "[ILLUSTRATION: /uploads/illustrations/demo.png | Sample diagram]",
      "",
      "Count the sides on each shape.",
    ].join("\n");
    const pages = splitIntoPages(text, 0, { smallIllustrations: true, mergeUnderfilled: true });
    expect(pages.length).toBe(1);
    expect(pages[0].some((l) => l.includes("ILLUSTRATION"))).toBe(true);
    expect(pages[0].some((l) => l.includes("Count the sides"))).toBe(true);
  });

  it("lets kid-size figures dominate the page (overflow text continues next)", () => {
    const text = [
      "[ILLUSTRATION: /uploads/illustrations/demo.png | Sample diagram]",
      "",
      "Grade 1 students learn that reading is a skill built with tools, not a talent you either have or do not have.",
      "Practice routines make progress visible each week for every student in the classroom.",
    ].join("\n");
    const pages = splitIntoPages(text, 0, { smallIllustrations: true, mergeUnderfilled: true });
    const figPage = pages.find((p) => p.some((l) => l.includes("ILLUSTRATION")));
    expect(figPage).toBeDefined();
    expect(pageVisualLines(figPage!, true)).toBeGreaterThan(18);
    expect(pages.some((p) => p.some((l) => l.includes("Grade 1") || l.includes("Practice")))).toBe(true);
  });

  it("gives every Children's Fiction illustration its own full-size page", () => {
    const preset = getReaderLayoutPreset("Children's Fiction", "A Christmas Story");
    expect(preset.smallIllustrations).toBe(false);
    const text = [
      "The children reached the snowy village just before sunset.",
      "[ILLUSTRATION: /uploads/illustrations/village.png | The village at dusk]",
      "They followed the warm lights toward the town square.",
      "[ILLUSTRATION: /uploads/illustrations/square.png | The decorated town square]",
      "Everyone gathered around the tree.",
    ].join("\n\n");
    const pages = splitIntoPages(text, 0, {
      smallIllustrations: preset.smallIllustrations,
      maxLines: preset.maxLines,
      mergeUnderfilled: true,
    });
    const artPages = pages.filter((page) => page.some((line) => /\[ILLUSTRATION:/.test(line)));
    expect(artPages).toHaveLength(2);
    for (const page of artPages) {
      expect(page.filter(Boolean)).toHaveLength(1);
      expect(page[0]).toContain("[ILLUSTRATION:");
    }
  });

  it("scanUnderfilledReaderPages reports fewer thin pages after schoolbook merge", () => {
    const chunks: string[] = [];
    for (let i = 0; i < 6; i++) {
      chunks.push(`[ILLUSTRATION: /uploads/illustrations/x${i}.png | fig]`);
      chunks.push("");
      chunks.push(`Only sentence ${i}.`);
      chunks.push("");
    }
    const withoutMerge = splitIntoPages(chunks.join("\n"), 0, {
      smallIllustrations: false,
      mergeUnderfilled: false,
    });
    expect(withoutMerge.some((p) => isUnderfilledPage(p, false, MAX_VISUAL_LINES))).toBe(true);

    const withMerge = splitIntoPages(chunks.join("\n"), 0, {
      smallIllustrations: true,
      mergeUnderfilled: true,
    });
    const stillThin = withMerge.filter((p) => isUnderfilledPage(p, true, MAX_VISUAL_LINES));
    expect(stillThin.length).toBeLessThan(
      withoutMerge.filter((p) => isUnderfilledPage(p, false, MAX_VISUAL_LINES)).length,
    );
  });

  it("mergeUnderfilledPages combines adjacent thin pages", () => {
    const pages = [["Only one short sentence here."], ["Another short sentence follows next."]];
    const merged = mergeUnderfilledPages(pages, true, MAX_VISUAL_LINES);
    expect(merged.length).toBe(1);
    expect(merged[0].join(" ")).toContain("Only one short");
    expect(MIN_PAGE_TEXT_WORDS).toBeGreaterThan(20);
  });

  it("densifySchoolbookPages pulls following text onto a half-filled page", () => {
    const pages = [
      [
        "You just learned how to sort shapes by sides.",
        "Keep that rule in mind while you look at the next figure.",
      ],
      [
        "Now count the sides on each shape and write the total on the line.",
        "Check your answers with a partner when you finish.",
        "If one shape was hard, circle it and try again tomorrow.",
      ],
    ];
    const before = pageVisualLines(pages[0], true);
    const densified = densifySchoolbookPages(pages, true, MAX_VISUAL_LINES);
    expect(pageVisualLines(densified[0], true)).toBeGreaterThan(before);
    expect(densified[0].join(" ")).toContain("count the sides");
  });

  it("never packs schoolbook pages past max visual lines", () => {
    const filler = Array.from({ length: 12 }, (_, i) =>
      `Paragraph ${i + 1} explains a concept with enough words to fill several reader lines toward the bottom of the fixed flipbook page.`,
    ).join("\n\n");
    const text = [
      "[ILLUSTRATION: /uploads/illustrations/a.png | A]",
      "Short note after the first figure for grade 2 readers.",
      "[ILLUSTRATION: /uploads/illustrations/b.png | B]",
      filler,
      "## Practice",
      "Try this practice item with a partner today.",
      "Write one sentence about fairness on the line.",
    ].join("\n\n");
    const pages = splitIntoPages(text, 0, { smallIllustrations: true, mergeUnderfilled: true });
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      expect(pageVisualLines(page, true)).toBeLessThanOrEqual(MAX_VISUAL_LINES + 0.51);
    }
  });

  it("densifyProsePages pulls following prose onto a half-filled novel page", () => {
    const pages = [
      [
        "The rain had stopped by the time she reached the station, but the platform was still slick with reflections.",
      ],
      [
        "She checked the timetable twice before noticing the stranger watching from the far end of the platform.",
        "When their eyes met, he looked away as if he had never been there at all.",
        "The train arrived with a hiss of brakes and a cloud of steam that smelled like wet wool.",
      ],
    ];
    const before = pageVisualLines(pages[0], false);
    const densified = densifyProsePages(pages, MAX_VISUAL_LINES);
    expect(pageVisualLines(densified[0], false)).toBeGreaterThan(before);
    expect(densified[0].join(" ")).toContain("stranger watching");
  });

  it("splits long novel paragraphs across pages without clipping", () => {
    const paragraph =
      "She walked through the market at dawn, past stalls of oranges and bread still warm from the oven, " +
      "past fishermen mending nets and children chasing each other between the carts, " +
      "until she reached the corner where the old bookshop stood with its green door and faded sign.";
    const text = Array.from({ length: 8 }, () => paragraph).join("\n\n");
    const pages = splitIntoPages(text, 0, { smallIllustrations: false, mergeUnderfilled: true });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(pageVisualLines(page, false)).toBeLessThanOrEqual(MAX_VISUAL_LINES + 0.51);
    }
    const slackTarget = MAX_VISUAL_LINES - NOVEL_BOTTOM_SLACK_LINES;
    const midPages = pages.slice(0, -1);
    expect(midPages.some((p) => pageVisualLines(p, false) >= slackTarget - 1)).toBe(true);
  });

  it("keeps Example / Practice headers with at least one follower (two when available)", () => {
    const filler = Array.from({ length: 18 }, (_, i) =>
      `Paragraph ${i + 1} explains a concept with enough words to fill the page gradually toward the bottom edge of the reader.`,
    ).join("\n\n");
    const text = [
      filler,
      "",
      "## Worked Example",
      "",
      "First example step: blend the sounds in the word.",
      "Second example step: write the word with correct spelling.",
      "",
      "## Practice",
      "",
      "Try reading these three words aloud.",
    ].join("\n");
    const pages = splitIntoPages(text, 0, { smallIllustrations: true, mergeUnderfilled: true });
    for (const page of pages) {
      const lines = page.map((l) => l.trim()).filter(Boolean);
      for (let i = 0; i < lines.length; i++) {
        if (/^##\s*Worked Example/i.test(lines[i]) || /^##\s*Practice/i.test(lines[i])) {
          const rest = lines.slice(i + 1);
          expect(rest.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("packs dialogue-heavy storybook pages tightly without overflowing or stranding dialogue cues", () => {
    const preset = getReaderLayoutPreset("Children's Fiction", "The Night Santa Lost His Glasses");
    const turns = Array.from({ length: 30 }, (_, i) =>
      i % 3 === 0
        ? `Santa whispered:`
        : `"Line ${i + 1} of crisp holiday dialogue with enough words to test real wrapping cleanly."`,
    ).join("\n\n");
    const pages = splitIntoPages(turns, 0, {
      smallIllustrations: preset.smallIllustrations,
      maxLines: preset.maxLines,
      mergeUnderfilled: true,
    });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(pageVisualLines(page, false)).toBeLessThanOrEqual(preset.maxLines + 0.05);
    }
    for (const page of pages.slice(0, -1)) {
      expect(pageVisualLines(page, false)).toBeGreaterThanOrEqual(preset.maxLines - 4);
      const lastNonBlank = [...page].reverse().find((l) => l.trim() !== "") || "";
      expect(lastNonBlank).not.toBe("Santa whispered:");
    }
  });

  it("measures bold inline prose lines as regular paragraphs rather than oversized section headers", () => {
    const lines = [
      ...Array.from({ length: 12 }, (_, i) => `Narrative paragraph ${i + 1} sets the holiday scene with warm lights and snow.`),
      "**also jake is here**",
      "**and yes i told him you were coming**",
      "**don't kill me**",
      "**love u**",
      "I stared at the glowing phone screen in the quiet car.",
    ].join("\n\n");
    const pages = splitIntoPages(lines, 0, {
      smallIllustrations: false,
      maxLines: MAX_VISUAL_LINES,
      mergeUnderfilled: true,
    });
    expect(pages.length).toBeGreaterThan(0);
    // First page should not flush early with a huge gap before the bold text messages.
    expect(pageVisualLines(pages[0], false)).toBeGreaterThan(22);
    for (const page of pages) {
      expect(pageVisualLines(page, false)).toBeLessThanOrEqual(MAX_VISUAL_LINES + 0.05);
    }
  });

  it("accounts for real rendered heights of worksheet fill-in lines, ruled lines, and ASCII puzzles so activity books never bleed", () => {
    const worksheetChapter = [
      "## Worksheet 3: The Cost Ledger (the part your habit does not want you to do)",
      "#### A) Sleep Cost",
      "- Does it delay bedtime? Yes / No",
      "If yes: average delay: ________ minutes",
      "- Next-day fatigue (1-10): ________",
      "**“What feeling is this habit trying to solve right now?”** ______________",
      "____________________________",
      "____________________________",
      "Date: ______________________",
      "Mood: ______________________",
      "#### B) Money Cost",
      "- Weekly estimate: $________",
      "- Monthly estimate: $________",
      "+---+---+---+---+---+",
      "| A | B | C | D | E |",
      "+---+---+---+---+---+",
      "| F | G | H | I | J |",
      "+---+---+---+---+---+",
    ].join("\n");

    const pages = splitIntoPages(worksheetChapter, 0, {
      smallIllustrations: true,
      maxLines: 27,
      mergeUnderfilled: true,
    });
    // 18 tall worksheet/puzzle lines (~37+ visual lines of real CSS height) must split across 2 pages, never cram onto 1 overflowing page.
    expect(pages.length).toBeGreaterThanOrEqual(2);
    for (const page of pages) {
      expect(pageVisualLines(page, true)).toBeLessThanOrEqual(27 + 0.05);
    }
  });

  it("LOCKED pagination measurements — do not alter without explicit user approval", () => {
    expect(LOCKED_READER_PAGINATION_SPEC).toEqual({
      PAGE_WIDTH_PX: 500,
      PAGE_HEIGHT_PX: 680,
      CONTENT_PAD_TOP: 16,
      CONTENT_PAD_SIDE: 20,
      CONTENT_PAD_BOTTOM: 28,
      CONTENT_WIDTH_PX: 460,
      CONTENT_HEIGHT_PX: 636,
      RUNNING_TITLE_PX: 26,
      RUNNING_TITLE_GAP_PX: 20,
      LAYOUT_SAFE_PX: 8,
      NET_CONTENT_PX: 582,
      BODY_FONT_PX: 12.5,
      BODY_LINE_HEIGHT: 1.65,
      PX_PER_LINE: 20.625,
      MAX_VISUAL_LINES: 28,
      WORKBOOK_MAX_VISUAL_LINES: 27,
      PX_PER_CHAR_REGULAR: 6.6,
      PX_PER_CHAR_WIDE: 7.6,
      CONTENT_PX_BODY: 460,
      CONTENT_PX_INDENTED: 440,
      CONTENT_PX_TEXTINDENT: 20,
      CHARS_PER_LINE_TABLE: 60,
      HEADER_PX_PER_LINE: 24,
      HEADER_MARGIN_PX: 20,
      HEADER_CHARS_PER_LINE: 42,
      WORKSHEET_HEADER_CHROME_PX: 32,
      WORKSHEET_HEADER_LINE_PX: 22.5,
      WORKSHEET_RULED_LINE_PX: 29.5,
      PUZZLE_PRE_CHROME_PX: 24,
      PUZZLE_PRE_LINE_PX: 10.5,
      ILLUST_LINES_STANDARD: 22,
      ILLUST_LINES_INLINE: 21,
      ILLUST_MARGIN_PX: 16,
      ILLUST_CAPTION_LINES: 1.2,
      BLANK_DIV_HEIGHT_PX: 8,
      SCHOOLBOOK_BOTTOM_SLACK_LINES: 2,
      NOVEL_BOTTOM_SLACK_LINES: 1.75,
      PARA_MARGIN_LINE_COST: 0.2,
      MIN_TRAILING_LINES_ON_SPLIT: 2,
    });

    // Ensure both reader components remain locked to fixed 500x680 geometry (never stretch mode).
    const bookReaderSrc = fs.readFileSync(
      path.resolve(process.cwd(), "client/src/pages/book-reader.tsx"),
      "utf8",
    );
    const previewSrc = fs.readFileSync(
      path.resolve(process.cwd(), "client/src/components/flipbook-preview.tsx"),
      "utf8",
    );
    expect(bookReaderSrc).toContain('size="fixed"');
    expect(bookReaderSrc).toContain("autoSize={false}");
    expect(bookReaderSrc).toContain("width={PAGE_WIDTH_PX}");
    expect(bookReaderSrc).toContain("height={PAGE_HEIGHT_PX}");
    expect(bookReaderSrc).not.toContain('size={isPortrait ? "fixed" : "stretch"}');

    expect(previewSrc).toContain('size="fixed"');
    expect(previewSrc).toContain("autoSize={false}");
    expect(previewSrc).toContain("width={PAGE_WIDTH_PX}");
    expect(previewSrc).toContain("height={PAGE_HEIGHT_PX}");
  });
});
