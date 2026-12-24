import { describe, expect, it } from "vitest";
import { isExactTitleAdjustmentMatch } from "../shared/titleReminderMatch";

describe("exact title adjustment matches", () => {
  it("marks exact catalog and published-title collisions", () => {
    expect(
      isExactTitleAdjustmentMatch({
        reasonCode: "external_catalog_match",
        reason: 'Exact Online catalog match found in Open Library: "The Forgotten Kingdom" by Signe Pike',
      }),
    ).toBe(true);
    expect(
      isExactTitleAdjustmentMatch({
        reasonCode: "exact_market_collision",
        reason: "Exact match on Amazon ('The House on Briar Lane')",
      }),
    ).toBe(true);
  });

  it("leaves near-exact and similar titles out of the exact-match color", () => {
    expect(
      isExactTitleAdjustmentMatch({
        reasonCode: "bestseller_lookalike",
        reason: "Near-exact match to Blake Pierce's 'A Neighbor's Lie'",
      }),
    ).toBe(false);
    expect(
      isExactTitleAdjustmentMatch({
        reasonCode: "similar_market_title",
        reason: "'Captain Whiskers' is an existing published children's book by Jeremy Strong",
      }),
    ).toBe(false);
  });
});
