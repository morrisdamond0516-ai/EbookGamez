import { describe, expect, it } from "vitest";
import { isNewLiveCover, matchBooksByTitleAndAuthor } from "../server/liveCoverAutoSync";

describe("live cover title and author matching", () => {
  it("matches a book by normalized title and author rather than environment IDs", () => {
    const development = [
      { id: 999, title: "  The Unclaimed Dragons of Veylan ", author: "EbookGamez", coverUrl: "/dev.png" },
    ];
    const live = [
      { id: 12, title: "the unclaimed dragons of veylan", author: " ebookgamez ", coverUrl: "/live.png" },
    ];

    const pairs = matchBooksByTitleAndAuthor(development, live);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].development.coverUrl).toBe("/dev.png");
    expect(pairs[0].live.coverUrl).toBe("/live.png");
  });

  it("does not treat When Panic Crests as a replacement for Calm Without Shame", () => {
    const development = [
      { title: "Calm Without Shame", author: "EbookGamez", coverUrl: "/calm-dev.png" },
    ];
    const live = [
      { title: "When Panic Crests", author: "EbookGamez", coverUrl: "/panic-live.png" },
    ];

    expect(matchBooksByTitleAndAuthor(development, live)).toEqual([]);
  });

  it("does not auto-pair duplicate title-and-author rows", () => {
    const development = [
      { title: "Afterlight", author: "EbookGamez", coverUrl: "/a.png" },
      { title: "Afterlight", author: "EbookGamez", coverUrl: "/b.png" },
    ];
    const live = [
      { title: "Afterlight", author: "EbookGamez", coverUrl: "/live.png" },
    ];

    expect(matchBooksByTitleAndAuthor(development, live)).toEqual([]);
  });
});

describe("when a live cover is pulled", () => {
  it("pulls only a live cover address that has not been reconciled", () => {
    expect(isNewLiveCover(undefined, "/a.png")).toBe(true);
    expect(isNewLiveCover("/a.png", "/b.png")).toBe(true);
    // unchanged on live: a newer or restored development cover is left alone
    expect(isNewLiveCover("/a.png", "/a.png")).toBe(false);
  });
});
