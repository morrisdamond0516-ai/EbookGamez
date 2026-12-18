import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkTitleOriginality,
  classifyTitleMatch,
  formatTitleCollisions,
  researchRelatedBookTitles,
} from "../server/titleOriginality";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("researchRelatedBookTitles", () => {
  it("searches both public catalogs before generation, deduplicates titles, and reports sources checked", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      return {
        ok: true,
        json: async () =>
          url.includes("openlibrary.org")
            ? { docs: [{ title: "The Christmas Cookie Caper" }, { title: "Winter at Home" }] }
            : {
                items: [
                  { volumeInfo: { title: "The Christmas Cookie Caper" } },
                  { volumeInfo: { title: "Holiday Lights" } },
                ],
              },
      } as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await researchRelatedBookTitles(["Christmas romance"]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.successfulSearches).toBe(2);
    expect(result.queryCount).toBe(1);
    expect(result.sourcesChecked).toEqual(["Open Library", "Google Books"]);
    expect(result.errors).toEqual([]);
    expect(result.titles).toEqual([
      "The Christmas Cookie Caper",
      "Winter at Home",
      "Holiday Lights",
    ]);
  });

  it("reports partial catalog outages while still returning reachable catalog titles", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes("googleapis.com")) {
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
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(/Google Books.*429/);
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
    expect(result.sourceErrors).toHaveLength(2);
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
            url.includes("openlibrary.org")
              ? {
                  docs: [
                    {
                      title: "Notes from the Brass Clockwork Automaton",
                      author_name: ["A. Author"],
                      first_publish_year: 2021,
                    },
                  ],
                }
              : { items: [] },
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
});
