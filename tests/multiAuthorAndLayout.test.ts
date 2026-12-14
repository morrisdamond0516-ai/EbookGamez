import assert from "node:assert/strict";
import { test } from "vitest";
import {
  getBlendedAuthorRoster,
  detectHolidayProfile,
  getGenreLayoutBlueprint,
  HOLIDAY_PROFILES,
} from "../shared/multiAuthorCatalog";
import {
  getReaderLayoutPreset,
  repairOrphanDialogueCues,
  isDialogueLeadInLine,
  isQuotedDialogueLine,
  MAX_VISUAL_LINES,
} from "../shared/readerPageSplit";

const CATALOG_GENRES = [
  "Literary Fiction", "Science Fiction", "Fantasy", "Mystery / Thriller",
  "Romance", "Horror", "Historical Fiction", "Adventure", "Dystopian",
  "Drama", "Young Adult Fiction", "Children's Fiction",
  "Self-Help / Personal Development", "Business / Entrepreneurship",
  "Finance / Investing", "Health & Wellness", "Psychology", "Productivity",
  "Biographies & Memoirs", "History", "Black History", "Science & Technology",
  "Philosophy", "Travel", "Parenting", "Relationships", "Education / Learning",
  "Guides & Manuals", "Cookbooks", "Workbooks", "Tutorials", "DIY / Crafts",
  "Fitness Programs", "Career Guides", "Poetry", "Short Story Collections",
  "Photography Books", "Art Books", "Graphic Novels", "Comics",
  "Religion", "Spirituality", "Mindfulness", "Motivational",
  "Manifestation / Law of Attraction", "Textbooks", "Research Books",
  "Case Studies", "Technical Manuals", "Reference Books",
  "Humor", "Pop Culture", "Fashion", "Home Décor", "Food & Drink",
  "Sports", "Gaming", "Film & Cinema", "Music", "Nature & Environment",
  "Writing & Creativity", "Journals", "Planners", "Prompt Books",
  "Coloring Books", "Activity Books", "Quote Books", "Holiday",
];

test("every catalog genre resolves to a dedicated multi-author roster (never generic fallback)", () => {
  for (const genre of CATALOG_GENRES) {
    const roster = getBlendedAuthorRoster(genre);
    assert.notEqual(
      roster.genreLabel,
      "General Non-Fiction",
      `Expected dedicated multi-author roster for "${genre}", got General Non-Fiction`,
    );
    assert.ok(
      roster.authors.length >= 5,
      `Expected at least 5 authors for "${genre}", got ${roster.authors.length}`,
    );
    assert.ok(
      roster.layoutBlueprint.promptBlock.includes("PAGE MEASUREMENT &"),
      `Expected layout blueprint prompt for "${genre}"`,
    );
  }
});

test("upgraded modern authors are present in core fiction and nonfiction rosters", () => {
  const romanceNames = getBlendedAuthorRoster("Romance").authors.map((a) => a.name);
  assert.ok(romanceNames.includes("Abby Jimenez"));
  assert.ok(romanceNames.includes("Ali Hazelwood"));

  const thrillerNames = getBlendedAuthorRoster("Mystery / Thriller").authors.map((a) => a.name);
  assert.ok(thrillerNames.includes("Freida McFadden"));
  assert.ok(thrillerNames.includes("Richard Osman"));

  const fantasyNames = getBlendedAuthorRoster("Fantasy").authors.map((a) => a.name);
  assert.ok(fantasyNames.includes("R.F. Kuang"));
  assert.ok(fantasyNames.includes("T.J. Klune"));

  const sciFiNames = getBlendedAuthorRoster("Science Fiction").authors.map((a) => a.name);
  assert.ok(sciFiNames.includes("Andy Weir"));
  assert.ok(sciFiNames.includes("Becky Chambers"));

  const bizNames = getBlendedAuthorRoster("Business / Entrepreneurship").authors.map((a) => a.name);
  assert.ok(bizNames.includes("Morgan Housel"));
  assert.ok(bizNames.includes("Ramit Sethi"));
});

test("automatic holiday detection covers all holiday profiles and blends with base genre", () => {
  assert.ok(HOLIDAY_PROFILES.length >= 9);

  const christmasRomance = getBlendedAuthorRoster("Romance", {
    title: "Snowfall Over Mistletoe Bakery: A Christmas Love Story",
  });
  assert.equal(christmasRomance.holiday?.id, "christmas");
  const crNames = christmasRomance.authors.map((a) => a.name);
  assert.ok(crNames.includes("Charles Dickens") || crNames.includes("Jenny Colgan"));
  assert.ok(crNames.includes("Emily Henry"));
  assert.ok(christmasRomance.techniqueSummary.includes("HOLIDAY AUTO-BLEND"));

  const halloweenKids = getBlendedAuthorRoster("Children's Fiction", {
    title: "The Secret of the Pumpkin Lantern on Halloween Night",
  });
  assert.equal(halloweenKids.holiday?.id, "halloween");
  assert.ok(halloweenKids.authors.some((a) => a.name === "Ray Bradbury"));
  assert.ok(halloweenKids.authors.some((a) => a.name === "Roald Dahl"));

  const thanksgivingCookbook = getBlendedAuthorRoster("Cookbooks", {
    title: "The Stress-Free Thanksgiving Feast",
  });
  assert.equal(thanksgivingCookbook.holiday?.id, "thanksgiving");
  assert.ok(thanksgivingCookbook.authors.some((a) => a.name === "Samin Nosrat"));

  const juneteenthHistory = detectHolidayProfile("Black History", {
    title: "Voices of Freedom: A Juneteenth Celebration",
  });
  assert.equal(juneteenthHistory?.id, "patriotic-heritage");

  const diwaliStory = detectHolidayProfile("Holiday", {
    title: "Lanterns of Light: A Diwali Family Tale",
  });
  assert.equal(diwaliStory?.id, "global-cultural");
});

test("genre layout presets match publishing formulas (inline vs full-page art)", () => {
  const novel = getReaderLayoutPreset("Mystery / Thriller");
  assert.equal(novel.mode, "novel");
  assert.equal(novel.smallIllustrations, false);

  const storybook = getReaderLayoutPreset("Children's Fiction");
  assert.equal(storybook.mode, "storybook");
  assert.equal(storybook.smallIllustrations, false);
  assert.equal(storybook.inlineIllustLines, 15);

  const christmasStorybook = getReaderLayoutPreset("Children's Fiction", "The Night Santa Lost His Glasses");
  assert.equal(christmasStorybook.smallIllustrations, false);

  const pictureBook = getReaderLayoutPreset("Picture Books");
  assert.equal(pictureBook.smallIllustrations, true);

  const cookbook = getReaderLayoutPreset("Cookbooks");
  assert.equal(cookbook.mode, "editorial");
  assert.equal(cookbook.smallIllustrations, true);
  assert.equal(cookbook.inlineIllustLines, 16);

  const comic = getReaderLayoutPreset("Graphic Novels");
  assert.equal(comic.mode, "comic");
  assert.equal(comic.smallIllustrations, true);

  const textbook = getGenreLayoutBlueprint("Textbooks");
  assert.equal(textbook.mode, "workbook");
  assert.equal(textbook.smallIllustrations, true);
});

test("repairOrphanDialogueCues moves a stranded dialogue lead-in onto the next page with its quote", () => {
  assert.equal(isDialogueLeadInLine("Maria leaned closer and whispered:"), true);
  assert.equal(isQuotedDialogueLine('"Meet me by the harbor at midnight."'), true);

  const pages = [
    ["The rain tapped against the windowpane.", "Maria leaned closer and whispered:"],
    ['"Meet me by the harbor at midnight."', "He nodded without a word."],
  ];
  const fixed = repairOrphanDialogueCues(pages, false, MAX_VISUAL_LINES);
  assert.equal(fixed.length, 2);
  assert.equal(fixed[0][fixed[0].length - 1], "The rain tapped against the windowpane.");
  assert.equal(fixed[1][0], "Maria leaned closer and whispered:");
  assert.equal(fixed[1][1], '"Meet me by the harbor at midnight."');
});
