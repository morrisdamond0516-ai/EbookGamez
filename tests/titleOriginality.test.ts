import { afterEach, describe, expect, it, vi } from "vitest";
import { researchRelatedBookTitles } from "../server/titleOriginality";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("researchRelatedBookTitles", () => {
  it("searches both public catalogs before generation and deduplicates returned titles", async () => {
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
    expect(result.titles).toEqual([
      "The Christmas Cookie Caper",
      "Winter at Home",
      "Holiday Lights",
    ]);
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
