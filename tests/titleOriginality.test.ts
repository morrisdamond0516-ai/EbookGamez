import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TITLE_CATALOG_COUNT,
  checkTitleOriginality,
  classifyTitleMatch,
  formatTitleCollisions,
  isOwnCatalogAuthor,
  parseAmazonSearchResults,
  researchRelatedBookTitles,
} from "../server/titleOriginality";

function catalogJson(url: string, payload: {
  openLibrary?: unknown;
  googleBooks?: unknown;
  amazon?: unknown;
  barnes?: unknown;
  goodreads?: unknown;
  apple?: unknown;
  archive?: unknown;
  loc?: unknown;
}) {
  if (url.includes("openlibrary.org")) return payload.openLibrary ?? { docs: [] };
  if (url.includes("googleapis.com")) return payload.googleBooks ?? { items: [] };
  if (url.includes("completion.amazon.com")) return payload.amazon ?? { suggestions: [] };
  if (url.includes("barnesandnoble.com")) return payload.barnes ?? [];
  if (url.includes("goodreads.com")) return payload.goodreads ?? [];
  if (url.includes("itunes.apple.com")) return payload.apple ?? { results: [] };
  if (url.includes("archive.org")) return payload.archive ?? { response: { docs: [] } };
  if (url.includes("loc.gov")) return payload.loc ?? { results: [] };
  return {};
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("researchRelatedBookTitles", () => {
  it("searches every public catalog before generation, deduplicates titles, and reports sources checked", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      return {
        ok: true,
        text: async () =>
          url.includes("amazon.com/s?")
            ? `<div data-component-type="s-search-result"><h2><span>christmas cookie books</span></h2></div>`
            : "",
        json: async () =>
          catalogJson(url, {
            openLibrary: { docs: [{ title: "The Christmas Cookie Caper" }, { title: "Winter at Home" }] },
            googleBooks: {
              items: [
                { volumeInfo: { title: "The Christmas Cookie Caper" } },
                { volumeInfo: { title: "Holiday Lights" } },
              ],
            },
            amazon: { suggestions: [{ value: "christmas cookie books" }] },
            barnes: [{ title: "Holiday Lights" }],
            goodreads: [{ bookTitleBare: "Winter at Home", author: { name: "A. Author" } }],
            apple: { results: [{ trackName: "The Christmas Cookie Caper", artistName: "A. Author" }] },
            archive: { response: { docs: [{ title: "Winter at Home" }] } },
            loc: { results: [{ title: "Holiday Lights" }] },
          }),
      } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await researchRelatedBookTitles(["Christmas romance"]);

    expect(fetchMock).toHaveBeenCalledTimes(TITLE_CATALOG_COUNT);
    expect(result.successfulSearches).toBe(TITLE_CATALOG_COUNT);
    expect(result.queryCount).toBe(1);
    expect(result.sourcesChecked).toEqual([
      "Open Library",
      "Google Books",
      "Amazon",
      "Barnes & Noble",
      "Goodreads",
      "Apple Books",
      "Internet Archive",
      "Library of Congress",
    ]);
    expect(result.errors).toEqual([]);
    expect(result.titles).toEqual([
      "The Christmas Cookie Caper",
      "Winter at Home",
      "Holiday Lights",
      "christmas cookie books",
    ]);
  });

  it("reports partial catalog outages while still returning reachable catalog titles", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (!url.includes("openlibrary.org")) {
          return { ok: false, status: 429 } as Response;
        }
        return {
          ok: true,
          json: async () => ({ docs: [{ title: "Lanterns Over Harbor" }] }),
        } as Response;
      }),
    );

    const result = await researchRelatedBookTitles(["cozy harbor mystery"]);

    expect(result.successfulSearches).toBe(1);
    expect(result.sourcesChecked).toEqual(["Open Library"]);
    expect(result.titles).toEqual(["Lanterns Over Harbor"]);
    expect(result.errors).toHaveLength(TITLE_CATALOG_COUNT - 1);
    expect(result.errors.some((error) => /Google Books.*429/.test(error))).toBe(true);
  });

  it("stops before paid generation when every public catalog search fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("catalog offline");
      }),
    );

    await expect(researchRelatedBookTitles(["Christmas romance"])).rejects.toThrow(
      "Could not presearch public book catalogs, so title generation was not started",
    );
  });
});

describe("classifyTitleMatch", () => {
  it("flags exact matches, near plural variants, and shared signature phrases", () => {
    expect(classifyTitleMatch("Clockwork Sparrow", "clockwork sparrow")).toBe("exact");
    expect(classifyTitleMatch("The Star Whales", "The Star Whale")).toBe("near");
    expect(
      classifyTitleMatch(
        "The Brass Clockwork Automaton Chronicles",
        "Secrets of the Brass Clockwork Automaton",
      ),
    ).toBe("near");
  });

  it("allows genuinely distinct titles", () => {
    expect(
      classifyTitleMatch("Saffron and Saltwater", "Midnight Ledger of Lisbon"),
    ).toBeNull();
  });

  it("does not treat a short published title as a near match for a longer original title", () => {
    expect(classifyTitleMatch("The Algorithm Says Wait", "Wait")).toBeNull();
    expect(classifyTitleMatch("The Temple That Listens", "The temple")).toBeNull();
    expect(classifyTitleMatch("A Love the Walls Remember", "The Walls Remember")).toBe("near");
  });
});

describe("checkTitleOriginality", () => {
  it("fails closed when all public catalogs are unreachable and failClosedOnNetworkError is true", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 503 }) as Response),
    );

    const result = await checkTitleOriginality("Saffron and Saltwater", {
      genre: "Fiction",
      failClosedOnNetworkError: true,
    });

    expect(result.ok).toBe(false);
    expect(result.sourcesChecked).toEqual([]);
    expect(result.sourceErrors).toHaveLength(TITLE_CATALOG_COUNT);
    expect(formatTitleCollisions(result)).toMatch(/Could not verify against public catalogs/i);
  });

  it("blocks titles that share a distinctive signature phrase with an external catalog book", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        return {
          ok: true,
          json: async () =>
            catalogJson(url, {
              openLibrary: {
                docs: [
                  {
                    title: "Notes from the Brass Clockwork Automaton",
                    author_name: ["A. Author"],
                    first_publish_year: 2021,
                  },
                ],
              },
            }),
        } as Response;
      }),
    );

    const result = await checkTitleOriginality("The Brass Clockwork Automaton Files", {
      genre: "Mystery",
      failClosedOnNetworkError: true,
    });

    expect(result.ok).toBe(false);
    expect(result.collisions).toHaveLength(1);
    expect(formatTitleCollisions(result)).toMatch(/Brass Clockwork Automaton/);
  });

  it("blocks an Amazon-only title that Open Library and Google Books miss", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        return {
          ok: true,
          json: async () =>
            catalogJson(url, {
              amazon: { suggestions: [{ value: "the bookshop on maple street" }] },
              goodreads: [
                {
                  bookTitleBare: "The Bookshop on Maple Street",
                  author: { name: "Stephen Kingery" },
                },
              ],
            }),
        } as Response;
      }),
    );

    const result = await checkTitleOriginality("The Bookshop on Maple Street", {
      genre: "Romance",
      failClosedOnNetworkError: true,
    });

    expect(result.ok).toBe(false);
    expect(result.collisions.some((hit) => hit.source === "amazon")).toBe(true);
    expect(result.collisions.some((hit) => hit.source === "goodreads")).toBe(true);
    expect(formatTitleCollisions(result)).toMatch(/Amazon|Goodreads/);
  });

  it("ignores our own Damond Morris catalog listings", async () => {
    expect(isOwnCatalogAuthor(["Damond Morris"])).toBe(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        return {
          ok: true,
          text: async () => "",
          json: async () =>
            catalogJson(url, {
              barnes: [{ title: "A Carpenter's Quiet Promise", metafields: [] }],
              amazon: { suggestions: [{ value: "A Carpenter's Quiet Promise" }] },
              goodreads: [
                {
                  bookTitleBare: "A Carpenter's Quiet Promise",
                  author: { name: "Damond Morris" },
                },
              ],
            }),
        } as Response;
      }),
    );

    const result = await checkTitleOriginality("A Carpenter's Quiet Promise", {
      genre: "Romance",
      failClosedOnNetworkError: true,
    });

    expect(result.ok).toBe(true);
    expect(result.collisions.every((hit) => !isOwnCatalogAuthor(hit.authors))).toBe(true);
    expect(result.collisions.some((hit) => hit.source === "goodreads")).toBe(false);
    expect(result.collisions.some((hit) => hit.source === "barnesandnoble")).toBe(false);
    expect(result.collisions.some((hit) => hit.source === "amazon")).toBe(false);
  });
});

describe("parseAmazonSearchResults", () => {
  it("reads real Amazon book-result titles instead of search-page chrome", () => {
    const html = `
      <h2>Results</h2>
      <div data-component-type="s-search-result">
        <h2><a><span>The House On Briar Lane</span></a></h2>
        <a class="a-size-base a-link-normal">Ada Writer</a>
      </div>
      <div data-component-type="s-search-result">
        <h2><span>The Last House on Briar Lane</span></h2>
      </div>
      <h2>More results</h2>
    `;
    expect(parseAmazonSearchResults(html, 10)).toEqual([
      { title: "The House On Briar Lane", authors: ["Ada Writer"] },
      { title: "The Last House on Briar Lane", authors: [] },
    ]);
  });
});
