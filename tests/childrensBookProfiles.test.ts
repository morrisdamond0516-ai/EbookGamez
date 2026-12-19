import { describe, expect, it } from "vitest";
import {
  CHILD_AUDIENCE_PROFILES,
  PICTURE_BOOK_STORE_POLICY,
  ensurePictureBookStoreContent,
  normalizeChildPictureBookOutline,
  parsePictureBookBackMatter,
  pictureBookStoreIssues,
  selectPictureBookChildActivities,
  splitPictureBookBackMatter,
  splitPictureBookPageContent,
  usesPictureBookStoreDesign,
  validateChildPictureBookContent,
} from "../shared/childrensBookProfiles";
import { checkIllustrationQuality } from "../server/contentStudio";

function createPages(pageCount: number, words = "Mia sees a star."): string {
  return Array.from({ length: pageCount }, (_, index) => {
    const page = index + 1;
    return `## Chapter ${page}: Page ${page} — A small moment\n${words}\n[ILLUSTRATION: Mia under a bright star]`;
  }).join("\n\n");
}

describe("age-aware children's book profiles", () => {
  it("defines short, illustration-led formats for the youngest readers", () => {
    expect(CHILD_AUDIENCE_PROFILES["toddler-2-3"]).toMatchObject({
      pageCount: 8,
      minWordsPerPage: 3,
      maxWordsPerPage: 18,
      illustrationsPerPage: 1,
    });
    expect(CHILD_AUDIENCE_PROFILES["preschool-3-5"]).toMatchObject({
      pageCount: 12,
      illustrationsPerPage: 1,
    });
    expect(CHILD_AUDIENCE_PROFILES["early-reader-5-7"]).toMatchObject({
      pageCount: 16,
      illustrationsPerPage: 1,
    });
  });

  it("removes outline preamble and requires one planned image on every numbered page", () => {
    const profile = CHILD_AUDIENCE_PROFILES["toddler-2-3"];
    const outline = `Planning notes that should not become a page.\n\n${createPages(8)}`;
    const normalized = normalizeChildPictureBookOutline(outline, profile);

    expect(normalized.startsWith("## Chapter 1: Page 1")).toBe(true);
    expect(normalized.match(/^## Chapter \d+: Page \d+/gm)).toHaveLength(8);
    expect(() => normalizeChildPictureBookOutline(createPages(7), profile)).toThrow(
      "exactly 8 numbered story pages",
    );
    expect(() =>
      normalizeChildPictureBookOutline(createPages(8).replace(
        "[ILLUSTRATION: Mia under a bright star]",
        "[ILLUSTRATION: Mia under a bright star]\n[ILLUSTRATION: A second scene]",
      ), profile),
    ).toThrow("exactly 1 illustration marker");
  });

  it("blocks page counts, page word counts, and illustration counts that miss the selected age rules", () => {
    const profile = CHILD_AUDIENCE_PROFILES["toddler-2-3"];
    expect(validateChildPictureBookContent(createPages(8), profile)).toEqual([]);

    const missingMarker = createPages(8).replace("[ILLUSTRATION: Mia under a bright star]", "");
    expect(validateChildPictureBookContent(missingMarker, profile)).toContain(
      "Story page 1 has 0 illustration markers; it requires exactly 1.",
    );

    const tooManyWords = createPages(
      8,
      "Mia walks down the snowy lane looking up at the bright golden star shining softly above every little green house on the quiet hill tonight.",
    );
    expect(validateChildPictureBookContent(tooManyWords, profile).some((issue) => issue.includes("allows 3–18"))).toBe(true);
    expect(validateChildPictureBookContent(createPages(7), profile)).toContain(
      "Toddlers (ages 2–3) requires exactly 8 story pages; found 7.",
    );
  });

  it("enforces picture-book page and illustration rules inside checkIllustrationQuality when the outline carries an audience band marker", () => {
    const outline = `${createPages(8)}\n\n<!-- CHILD_AUDIENCE_BAND:toddler-2-3 -->`;
    const validContent = Array.from({ length: 8 }, (_, index) => {
      const page = index + 1;
      return `## Chapter ${page}: Page ${page} — Star\nMia sees a star.\n\n[ILLUSTRATION: /objstore/illustrations/page-${page}.png]`;
    }).join("\n\n");
    const validChapters = [...validContent.matchAll(/##\s*Chapter\s+(\d+)/gi)];
    const passing = checkIllustrationQuality(validContent, validChapters, "Children's Fiction", outline);
    expect(passing.hasBlockingIssues).toBe(false);

    const shortContent = Array.from({ length: 6 }, (_, index) => {
      const page = index + 1;
      return `## Chapter ${page}: Page ${page} — Star\nMia sees a star.\n\n[ILLUSTRATION: /objstore/illustrations/page-${page}.png]`;
    }).join("\n\n");
    const shortChapters = [...shortContent.matchAll(/##\s*Chapter\s+(\d+)/gi)];
    const failing = checkIllustrationQuality(shortContent, shortChapters, "Children's Fiction", outline);
    expect(failing.hasBlockingIssues).toBe(true);
    expect(failing.issues.some((issue) => issue.includes("requires exactly 8 story pages"))).toBe(true);
  });

  it("supports an explicit Adult (ages 18+) profile without forcing a picture-book page count or single genre", () => {
    const adult = CHILD_AUDIENCE_PROFILES["adult-18-plus"];
    expect(adult).toMatchObject({
      id: "adult-18-plus",
      label: "Adult (ages 18+)",
      ageRange: "18+",
      format: "adult",
    });
    expect(adult.genre).toBeUndefined();
    expect(adult.pageCount).toBeUndefined();
    expect(validateChildPictureBookContent("Any full-length adult novel content", adult)).toEqual([]);
  });

  it("keeps all dialogue and narration together on the left page and places the illustration on the right page even if a marker appears mid-page", () => {
    const midMarkerChapter = `“CHOO!”

[ILLUSTRATION: /objstore/illustrations/popcorn.png | Popcorn sprays from the tree]

Popcorn pops from every branch!`;

    const spread = splitPictureBookPageContent(midMarkerChapter);
    expect(spread.textLines).toEqual(["“CHOO!”", "Popcorn pops from every branch!"]);
    expect(spread.illustrationLines).toEqual([
      "[ILLUSTRATION: /objstore/illustrations/popcorn.png | Popcorn sprays from the tree]",
    ]);
  });

  it("keeps activity back matter off the last story page so picture-book word limits still pass", () => {
    const profile = CHILD_AUDIENCE_PROFILES["toddler-2-3"];
    const story = createPages(8);
    const withActivities = `${story}\n\n# Read-Aloud Tips\n\nSay CHOO loudly and happily with the children.\n\n## Use the Sound Words\n\nPat, pat should sound soft.`;
    const split = splitPictureBookBackMatter(withActivities);

    expect(split.story).toBe(story);
    expect(split.backMatter.startsWith("# Read-Aloud Tips")).toBe(true);
    expect(validateChildPictureBookContent(withActivities, profile)).toEqual([]);
    expect(parsePictureBookBackMatter(split.backMatter).map((section) => section.title)).toEqual([
      "Read-Aloud Tips",
    ]);
  });

  it("keeps a short set of child activities and drops grown-up notes for picture books", () => {
    const sections = parsePictureBookBackMatter(`
# For Grown-Ups: Reading This Book Together

Read together.

# Read-Aloud Tips

Say CHOO.

# Let's Talk About the Story

Ask questions.

# Count the Popcorn

Count the puffs.

# The Sound Word Game

Find the sounds.

# Tickle-Tree Wiggle: A Movement Rhyme

Wiggle.

# Draw Your Own Magic Tree

Draw.

# Make a Popcorn Garland

String popcorn.

# Pip's Christmas Kindness Challenge

Be kind.

# Pip's Bedtime Countdown

Count down.

# Little Words to Learn

Tree.

# Extra Bonus Puzzle

Too many.

# A Note From the Author

Thank you.
`);
    expect(selectPictureBookChildActivities(sections).map((section) => section.title)).toEqual([
      "Count the Popcorn",
      "The Sound Word Game",
      "Tickle-Tree Wiggle: A Movement Rhyme",
      "Draw Your Own Magic Tree",
      "Make a Popcorn Garland",
      "Pip's Christmas Kindness Challenge",
      "Pip's Bedtime Countdown",
      "Little Words to Learn",
    ]);
  });

  it("applies the picture-book store design by book type and age, not by one title or page count", () => {
    const pictureBook = createPages(8);
    const chapterBook = Array.from({ length: 12 }, (_, index) => {
      return `## Chapter ${index + 1}: A longer adventure\n${"The children walked through the forest and talked about the mystery. ".repeat(20)}`;
    }).join("\n\n");

    expect(usesPictureBookStoreDesign(pictureBook, "Children's Fiction")).toBe(true);
    expect(usesPictureBookStoreDesign(createPages(12), "Children's Fiction")).toBe(true);
    expect(usesPictureBookStoreDesign(chapterBook, "Children's Fiction")).toBe(false);
    expect(PICTURE_BOOK_STORE_POLICY.d2dIncident).toMatch(/Needs Attention/);
    expect(PICTURE_BOOK_STORE_POLICY.assemble).toMatch(/The Story/);
    expect(PICTURE_BOOK_STORE_POLICY.d2dEpubReject).toMatch(/container\.xml/);
    expect(CHILD_AUDIENCE_PROFILES["middle-grade-8-12"].requirements.join(" ")).not.toMatch(/4–8 short child activities/);
  });

  it("records the D2D length lesson and fills missing picture-book activities for store files", () => {
    const storyOnly = createPages(8, "Pip finds a tree.");
    expect(pictureBookStoreIssues(storyOnly, "Children's Fiction").join(" ")).toMatch(/Draft2Digital/);

    const stored = ensurePictureBookStoreContent(
      `${storyOnly}\n\n# For Grown-Ups\n\nRead together.\n\n# Count the Pictures\n\nCount the stars.`,
      "Star Pictures",
      "Children's Fiction",
    );
    const kept = selectPictureBookChildActivities(
      parsePictureBookBackMatter(splitPictureBookBackMatter(stored).backMatter),
    );
    expect(stored).not.toContain("For Grown-Ups");
    expect(kept.length).toBeGreaterThanOrEqual(4);
    expect(kept.length).toBeLessThanOrEqual(8);
    expect(kept[0].title).toBe("Count the Pictures");
  });
});
