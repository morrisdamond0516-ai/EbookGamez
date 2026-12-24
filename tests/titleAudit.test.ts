import { describe, expect, it } from "vitest";
import {
  detectTruncatedOrStuffedTitle,
  evaluateSingleTitleDeterministic,
  stripEducationalReminders,
  stripOwnAuthorReminder,
} from "../server/titleAudit";
import { isOwnCatalogAuthor } from "../server/titleOriginality";

describe("zero-cost library title audit", () => {
  it("flags trademarked franchise phrases as high risk", () => {
    const hit = evaluateSingleTitleDeterministic({
      id: 612,
      title: "The Cartographer of Forgotten Realms: A High Fantasy Epic",
      genre: "Fantasy",
      status: "published",
    });
    expect(hit).not.toBeNull();
    expect(hit?.risk).toBe("high");
    expect(hit?.reasonCode).toBe("trademark_risk");
  });

  it("flags truncated mid-word KDP titles as high risk", () => {
    expect(
      detectTruncatedOrStuffedTitle(
        "Influencer Cult Wellness Retreat Mystery A Psychological Thriller About Social M",
      ),
    ).toBeTruthy();
    expect(
      detectTruncatedOrStuffedTitle(
        "The Subscription Society A Near-Future Dystopia Where Housing, Healthcare, and F",
      ),
    ).toBeTruthy();
    expect(
      detectTruncatedOrStuffedTitle(
        "The Women Codebreakers of WWII A historical fiction thriller set inside Bletchle",
      ),
    ).toBeTruthy();
  });

  it("exempts Classic public-domain books from title collision reminders", () => {
    const hit = evaluateSingleTitleDeterministic({
      id: 1,
      title: "The Midnight Librarian",
      genre: "Classic Literature",
      status: "published",
    });
    expect(hit).toBeNull();
  });

  it("keeps educational and schoolbook titles off the reminder list", () => {
    expect(
      evaluateSingleTitleDeterministic({
        id: 810,
        title: "General Biology I",
        genre: "Textbooks",
        status: "published",
      }),
    ).toBeNull();
    expect(
      evaluateSingleTitleDeterministic({
        id: 759,
        title: "Kindergarten Phonics & Early Reading",
        genre: "Workbooks",
        status: "published",
        description: "[Schoolbooks Catalog] Kindergarten phonics",
      }),
    ).toBeNull();
    expect(
      stripEducationalReminders([
        {
          draftId: 810,
          title: "General Biology I",
          genre: "Textbooks",
          status: "published",
          risk: "high",
          reasonCode: "external_catalog_match",
          reason: 'Exact Online catalog match found in Open Library: "General Biology I"',
          flaggedAt: "2026-12-21T11:24:11.950Z",
        },
        {
          draftId: 725,
          title: "Captain Whiskers and the Pirate Moon",
          genre: "Children's Fiction",
          status: "published",
          risk: "high",
          reasonCode: "similar_market_title",
          reason: "'Captain Whiskers' is an existing published children's book by Jeremy Strong",
          flaggedAt: "2026-12-21T11:24:11.950Z",
        },
      ]).map((item) => item.draftId),
    ).toEqual([725]);
  });

  it("leaves distinctive original titles clean", () => {
    const hit = evaluateSingleTitleDeterministic({
      id: 1010,
      title: "My Tree Snows Popcorn for Christmas!",
      genre: "Children's Fiction",
      status: "published",
    });
    expect(hit).toBeNull();
  });

  it("does not treat Damond Morris catalog listings as outside collisions", () => {
    expect(isOwnCatalogAuthor(["Damond Morris"])).toBe(true);
    expect(isOwnCatalogAuthor(["Joyce Wagner"])).toBe(false);

    expect(
      stripOwnAuthorReminder({
        draftId: 885,
        title: "My Tree Snows Popcorn for Christmas!",
        genre: "Children's Fiction",
        status: "published",
        risk: "high",
        reasonCode: "external_catalog_match",
        reason: 'Exact Online catalog match found in Barnes & Noble: "My Tree Snows Popcorn for Christmas!" by Damond Morris',
        matchedExternal: "My Tree Snows Popcorn for Christmas! by Damond Morris",
        flaggedAt: "2026-12-21T11:24:11.950Z",
      }),
    ).toBeNull();

    const kept = stripOwnAuthorReminder({
      draftId: 725,
      title: "Captain Whiskers and the Pirate Moon",
      genre: "Children's Fiction",
      status: "published",
      risk: "high",
      reasonCode: "similar_market_title",
      reason: `'Captain Whiskers' is an existing published children's book by Jeremy Strong; Online catalog match found in Goodreads: "Captain Whiskers and the Pirate Moon" by Damond Morris`,
      matchedExternal: "Captain Whiskers (Jeremy Strong) | Captain Whiskers and the Pirate Moon by Damond Morris",
      flaggedAt: "2026-12-21T11:24:11.950Z",
    });
    expect(kept?.reason).toMatch(/Jeremy Strong/);
    expect(kept?.reason).not.toMatch(/Damond Morris/);
    expect(kept?.matchedExternal).toBe("Captain Whiskers (Jeremy Strong)");
  });
});
