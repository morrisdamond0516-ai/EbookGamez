import { describe, expect, it, vi } from "vitest";
import { extractCleanTitle } from "../server/contentStudio";
import {
  buildTitleCraftPromptGuide,
  critiqueTitleCandidates,
  evaluateTitleDeterministically,
  extractDistinctiveTitleWords,
  titleReusesForbiddenWord,
} from "../server/titleCraft";
import { CHILD_AUDIENCE_PROFILES } from "../shared/childrensBookProfiles";

describe("extractCleanTitle punctuation preservation", () => {
  it("preserves natural book-title punctuation instead of stripping commas, question marks, or colons", () => {
    expect(extractCleanTitle("Little Hands, Soft Star")).toBe("Little Hands, Soft Star");
    expect(extractCleanTitle("Where Does the Soft Star Sleep?")).toBe("Where Does the Soft Star Sleep?");
    expect(extractCleanTitle("Goodnight, Little Pine!")).toBe("Goodnight, Little Pine!");
    expect(extractCleanTitle("Salt & Starlight: A Winter Fable")).toBe("Salt & Starlight: A Winter Fable");
    expect(extractCleanTitle("**The Star on the Lowest Bough**")).toBe("The Star on the Lowest Bough");
  });
});

describe("evaluateTitleDeterministically", () => {
  it("rejects choppy baby-talk mashups, plot spoilers, and generic clichés", () => {
    const toddler = CHILD_AUDIENCE_PROFILES["toddler-2-3"];
    for (const bad of [
      "My Turn Star",
      "You Hold I Hang",
      "Up Down Merry Christmas",
      "One Soft Star One Big Cuddle",
      "Jo's Christmas Star Goes Here",
      "Jo Learns to Share",
      "A Christmas Story",
      "The Magic of Christmas",
      "The Baker's Secret",
    ]) {
      const check = evaluateTitleDeterministically(bad, {
        genre: "Children's Fiction",
        audienceProfile: toddler,
      });
      expect(check.ok, `Expected "${bad}" to be rejected`).toBe(false);
    }
  });

  it("accepts lyrical, natural, bookstore-ready titles", () => {
    const toddler = CHILD_AUDIENCE_PROFILES["toddler-2-3"];
    for (const good of [
      "The Star on the Lowest Bough",
      "Where the Soft Star Sleeps",
      "A Pocketful of Winter Light",
      "Goodnight, Little Pine",
      "Before the Lanterns Fade",
    ]) {
      const check = evaluateTitleDeterministically(good, {
        genre: "Children's Fiction",
        audienceProfile: toddler,
      });
      expect(check.ok, `Expected "${good}" to pass, got: ${check.reasons.join(", ")}`).toBe(true);
    }
  });
});

describe("buildTitleCraftPromptGuide", () => {
  it("gives warm, lyrical picture-book guidance for toddlers without leaking page word-count limits", () => {
    const guide = buildTitleCraftPromptGuide("Children's Fiction", CHILD_AUDIENCE_PROFILES["toddler-2-3"]);
    expect(guide).toContain("Goodnight Moon");
    expect(guide).toContain("NEVER use choppy baby-talk fragments");
    expect(guide).not.toContain("3–18 words");
  });
});

describe("critiqueTitleCandidates fail-closed editorial gate", () => {
  it("rejects titles below the 8/10 sense or poetic threshold even if the model marks verdict as pass", async () => {
    const mockClient = {
      chat: {
        completions: {
          create: vi.fn(async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    reviews: [
                      {
                        title: "Flat Winter Book",
                        senseAndGrammar: 8,
                        poeticCraft: 6,
                        emotionalPull: 7,
                        genreAndCoverFit: 7,
                        verdict: "pass",
                        reason: "Plain phrasing.",
                      },
                      {
                        title: "The Star on the Lowest Bough",
                        senseAndGrammar: 9,
                        poeticCraft: 9,
                        emotionalPull: 9,
                        genreAndCoverFit: 9,
                        verdict: "pass",
                        reason: "Warm, musical, and evocative.",
                      },
                    ],
                  }),
                },
              },
            ],
          })),
        },
      },
    } as any;

    const reviews = await critiqueTitleCandidates({
      client: mockClient,
      model: "gpt-6.1-sol",
      candidates: [
        { title: "Flat Winter Book" },
        { title: "The Star on the Lowest Bough" },
      ],
      genre: "Children's Fiction",
      bookContext: "A cozy toddler picture book about hanging a soft Christmas star on a low branch.",
      audienceProfile: CHILD_AUDIENCE_PROFILES["toddler-2-3"],
    });

    expect(reviews.get("flat winter book")?.verdict).toBe("reject");
    expect(reviews.get("the star on the lowest bough")?.verdict).toBe("pass");
    expect(reviews.get("the star on the lowest bough")?.average).toBe(9);
  });

  it("throws when the editorial critic returns empty or unreadable output", async () => {
    const emptyClient = {
      chat: { completions: { create: vi.fn(async () => ({ choices: [{ message: { content: "" } }] })) } },
    } as any;

    await expect(
      critiqueTitleCandidates({
        client: emptyClient,
        model: "gpt-6.1-sol",
        candidates: [{ title: "The Star on the Lowest Bough" }],
        genre: "Children's Fiction",
        bookContext: "Test concept",
      }),
    ).rejects.toThrow(/empty response/i);
  });
});

describe("extractDistinctiveTitleWords & titleReusesForbiddenWord", () => {
  it("extracts character names and central motif nouns while allowing broad seasonal anchors", () => {
    const words = extractDistinctiveTitleWords([
      "Jo's Christmas Star Goes Here",
      "The Softest Star",
      "A Star in Jo's Hands",
    ]);
    expect(words).toContain("jo");
    expect(words).toContain("star");
    expect(words).toContain("hands");
    expect(words).not.toContain("christmas");
    expect(words).not.toContain("the");
  });

  it("blocks new titles that reuse forbidden motif words or plural variants, while allowing fresh Christmas angles", () => {
    const forbidden = extractDistinctiveTitleWords(["A Star in Jo's Hands", "The Softest Star"]);
    expect(titleReusesForbiddenWord("Where the Christmas Stars Shine", forbidden)).toBe("star");
    expect(titleReusesForbiddenWord("Jo's Snowy Sleigh Ride", forbidden)).toBe("jo");
    expect(titleReusesForbiddenWord("When the Gingerbread Kitchen Wakes", forbidden)).toBeNull();
    expect(titleReusesForbiddenWord("Bells in the Snowy Pines", forbidden)).toBeNull();
  });
});
