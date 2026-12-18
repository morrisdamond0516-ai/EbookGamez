import { describe, expect, it } from "vitest";
import {
  CHILD_AUDIENCE_PROFILES,
  normalizeChildPictureBookOutline,
  validateChildPictureBookContent,
} from "../shared/childrensBookProfiles";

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

    const tooManyWords = createPages(8, "Mia sees a bright golden star above the little green house.");
    expect(validateChildPictureBookContent(tooManyWords, profile).some((issue) => issue.includes("allows 3–18"))).toBe(true);
    expect(validateChildPictureBookContent(createPages(7), profile)).toContain(
      "Toddlers (ages 2–3) requires exactly 8 story pages; found 7.",
    );
  });
});
