import { describe, expect, it } from "vitest";
import {
  detectTruncatedOrStuffedTitle,
  evaluateSingleTitleDeterministic,
} from "../server/titleAudit";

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

  it("leaves distinctive original titles clean", () => {
    const hit = evaluateSingleTitleDeterministic({
      id: 1010,
      title: "My Tree Snows Popcorn for Christmas!",
      genre: "Children's Fiction",
      status: "published",
    });
    expect(hit).toBeNull();
  });
});
