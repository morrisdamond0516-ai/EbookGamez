import { describe, expect, it, vi } from "vitest";
import { extractCleanTitle } from "../server/contentStudio";
import {
  buildTitleCraftPromptGuide,
  buildTitleSearchRoundBrief,
  critiqueTitleCandidates,
  evaluateTitleDeterministically,
  extractDistinctiveTitleWords,
  extractTitleHooksFromBook,
  findBookSupportForTitleWord,
  findTitleWordsMissingFromBook,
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
  it("rejects choppy baby-talk mashups, greeting-card wallpaper, plot spoilers, and generic clichés", () => {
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
      "The Softest Star",
      "Christmas Bells at Our Door",
      "A Jingle in Ada's Hands",
      "A Ribbon for the Little Tree",
      "Red Velvet, Golden Bells",
    ]) {
      const check = evaluateTitleDeterministically(bad, {
        genre: "Children's Fiction",
        audienceProfile: toddler,
      });
      expect(check.ok, `Expected "${bad}" to be rejected`).toBe(false);
    }
  });

  it("accepts playful, high-concept, imaginative, bookstore-ready titles", () => {
    const toddler = CHILD_AUDIENCE_PROFILES["toddler-2-3"];
    for (const good of [
      "The Penguin Who Sneaked on the Sleigh",
      "Don't Wake the Gingerbread Bear!",
      "Captain Whiskers and the Pirate Moon",
      "Who Borrowed Santa's Left Boot?",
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
  it("gives playful, high-concept picture-book guidance for toddlers without leaking page word-count limits", () => {
    const guide = buildTitleCraftPromptGuide("Children's Fiction", CHILD_AUDIENCE_PROFILES["toddler-2-3"]);
    expect(guide).toContain("Dragons Love Tacos");
    expect(guide).toContain("GREETING-CARD TEST");
    expect(guide).toContain("READER CLARITY");
    expect(guide).toContain("SPECIFIC TO THIS BOOK");
    expect(guide).toContain("BEAUTY, GRACE, ELEGANCE, AND MEANING");
    expect(guide).toContain("WORD TRUTH");
    expect(guide).toContain("WORD FITNESS");
    expect(guide).toContain("POETIC SYNONYMS");
    expect(guide).toContain("The Midnight Librarian");
    expect(guide).not.toContain("3–18 words");
  });
});

describe("title word truth and graceful word choice", () => {
  const midnightBook = `${"The midnight librarian kept the lost endings in the archive. ".repeat(8)}`;
  const clockworkBook = `${"The clockwork forest turned with hidden gears while the fox listened for the engine under the trees. ".repeat(6)}`;
  const romanceBook = `${"Love letters waited in the plaster walls of the house on Briar Lane. ".repeat(8)}`;

  it("rejects distinctive title words that the manuscript does not contain", () => {
    expect(findTitleWordsMissingFromBook("Where the Trees Have Gears", midnightBook)).toContain("gears");
    const check = evaluateTitleDeterministically("The Engine Beneath the Trees", {
      genre: "Fantasy",
      bookText: midnightBook,
    });
    expect(check.ok).toBe(false);
    expect(check.reasons.join(" ")).toMatch(/not found in this book/i);
  });

  it("allows a faithful poetic synonym when the book contains the supporting word", () => {
    const forestBook = `${"The clockwork forest turned while the fox listened under the trees. ".repeat(8)}`;
    expect(findTitleWordsMissingFromBook("The Clockwork Woods", forestBook)).toEqual([]);
    expect(findBookSupportForTitleWord(forestBook, "woods")).toBe("forest");
    const allowed = evaluateTitleDeterministically("The Clockwork Woods", {
      genre: "Children's Fiction",
      bookText: forestBook,
    });
    expect(allowed.ok).toBe(true);

    expect(findTitleWordsMissingFromBook("The Library That Lost Its Endings", midnightBook)).toEqual([]);
    expect(findBookSupportForTitleWord(midnightBook, "library")).toBe("archive");
    const libraryTitle = evaluateTitleDeterministically("The Library That Lost Its Endings", {
      genre: "Fantasy",
      bookText: midnightBook,
    });
    expect(libraryTitle.ok).toBe(true);
  });

  it("still rejects a poetic-sounding word that has no synonym support in the book", () => {
    expect(findTitleWordsMissingFromBook("The Marble Letters of Briar Lane", romanceBook)).toContain("marble");
    const check = evaluateTitleDeterministically("The Marble Letters of Briar Lane", {
      genre: "Romance",
      bookText: romanceBook,
    });
    expect(check.ok).toBe(false);
  });

  it("accepts true beautiful words such as midnight and librarian", () => {
    const check = evaluateTitleDeterministically("The Midnight Librarian", {
      genre: "Fantasy",
      bookText: midnightBook,
    });
    expect(check.ok).toBe(true);
    expect(findTitleWordsMissingFromBook("The Midnight Librarian", midnightBook)).toEqual([]);
  });

  it("allows a manuscript word such as plaster when the romance book actually contains it", () => {
    expect(findTitleWordsMissingFromBook("Love Letters in the Plaster", romanceBook)).toEqual([]);
    const check = evaluateTitleDeterministically("Love Letters in the Plaster", {
      genre: "Romance",
      bookText: romanceBook,
    });
    expect(check.ok).toBe(true);
  });

  it("still requires gears to be true to the book before beauty is judged", () => {
    expect(findTitleWordsMissingFromBook("Where the Trees Have Gears", clockworkBook)).toEqual([]);
    const check = evaluateTitleDeterministically("Where the Trees Have Gears", {
      genre: "Children's Fiction",
      bookText: clockworkBook,
    });
    expect(check.ok).toBe(true);
  });
});

describe("critiqueTitleCandidates fail-closed editorial gate", () => {
  it("rejects titles below the 8/10 originality/twist or poetic threshold even if the model marks verdict as pass", async () => {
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
                        title: "Winter Bells at the Window",
                        readerClarity: 6,
                        specificity: 5,
                        toneFit: 7,
                        sayability: 8,
                        coverFit: 7,
                        restraint: 6,
                        beauty: 6,
                        wordMeaning: 5,
                        senseAndGrammar: 9,
                        poeticCraft: 8,
                        originalityAndTwist: 5,
                        genreAndCoverFit: 7,
                        verdict: "pass",
                        reason: "Pleasant but sounds like a generic greeting card.",
                      },
                      {
                        title: "Don't Wake the Gingerbread Bear!",
                        readerClarity: 9,
                        specificity: 9,
                        toneFit: 9,
                        sayability: 9,
                        coverFit: 9,
                        restraint: 9,
                        beauty: 9,
                        wordMeaning: 9,
                        senseAndGrammar: 9,
                        poeticCraft: 9,
                        originalityAndTwist: 9,
                        genreAndCoverFit: 9,
                        verdict: "pass",
                        reason: "A stranger can tell this is a playful children's book about this bear.",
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
        { title: "Winter Bells at the Window" },
        { title: "Don't Wake the Gingerbread Bear!" },
      ],
      genre: "Children's Fiction",
      bookContext: "A playful toddler Christmas picture book about a sleepy gingerbread bear.",
      audienceProfile: CHILD_AUDIENCE_PROFILES["toddler-2-3"],
    });

    expect(reviews.get("winter bells at the window")?.verdict).toBe("reject");
    expect(reviews.get("don't wake the gingerbread bear!")?.verdict).toBe("pass");
    expect(reviews.get("don't wake the gingerbread bear!")?.average).toBe(9);
    expect(reviews.get("don't wake the gingerbread bear!")?.beauty).toBe(9);
    expect(reviews.get("don't wake the gingerbread bear!")?.wordMeaning).toBe(9);
  });

  it("rejects a title whose words lack beauty or manuscript meaning even if the model marks verdict as pass", async () => {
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
                        title: "Love Letters in the Plaster",
                        readerClarity: 9,
                        specificity: 9,
                        toneFit: 8,
                        sayability: 9,
                        coverFit: 8,
                        restraint: 8,
                        beauty: 6,
                        wordMeaning: 6,
                        verdict: "pass",
                        reason: "Plaster is in the walls, but it is not a graceful romance title word.",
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
      candidates: [{ title: "Love Letters in the Plaster" }],
      genre: "Romance",
      bookContext: "Love letters waited in the plaster walls of the house on Briar Lane.",
    });

    expect(reviews.get("love letters in the plaster")?.verdict).toBe("reject");
    expect(reviews.get("love letters in the plaster")?.beauty).toBe(6);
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

describe("title search hooks and retry strategy", () => {
  it("pulls distinctive names from the manuscript for later title rounds", () => {
    const hooks = extractTitleHooksFromBook(
      "Eleanor left letters in Wren House. Wes returned to Wren House to read Eleanor's letters.",
    );
    expect(hooks.some((hook) => /eleanor/i.test(hook))).toBe(true);
    expect(hooks.some((hook) => /wren/i.test(hook))).toBe(true);
  });

  it("changes strategy after a miss and names colliding titles to avoid", () => {
    const brief = buildTitleSearchRoundBrief({
      round: 5,
      hooks: ["Wren House", "Eleanor"],
      collidingTitles: ["Love Letters for the Living"],
    });
    expect(brief).toMatch(/Abandon every colliding phrase/i);
    expect(brief).toMatch(/Love Letters for the Living/);
    expect(brief).toMatch(/Wren House/);
  });

  it("asks later rounds to enhance titles with a subtitle and a book hook", () => {
    const brief = buildTitleSearchRoundBrief({
      round: 4,
      hooks: ["Wren House"],
      collidingTitles: [],
    });
    expect(brief).toMatch(/subtitle/i);
    expect(brief).toMatch(/Wren House/);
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
