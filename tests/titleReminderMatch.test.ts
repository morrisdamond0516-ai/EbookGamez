import { describe, expect, it } from "vitest";
import { isExactTitleAdjustmentMatch, isKdpTitleProblem } from "../shared/titleReminderMatch";

describe("KDP title problems", () => {
  it("flags keyword stuffing, trademarks, bestseller look-alikes and our own duplicates", () => {
    expect(isKdpTitleProblem({ reasonCode: "truncated_or_keyword_stuffed", reason: "Title is over 95 characters" })).toBe(true);
    expect(isKdpTitleProblem({ reasonCode: "trademark_risk", reason: 'Contains trademarked phrase "forgotten realms"' })).toBe(true);
    expect(isKdpTitleProblem({ reasonCode: "bestseller_lookalike", reason: "Near-exact match to 'Echoes of Us'" })).toBe(true);
    expect(isKdpTitleProblem({ reasonCode: "internal_duplicate", reason: "Exact duplicate of Draft #12" })).toBe(true);
  });

  it("flags a catalog match whose reason also carries a KDP or trademark warning", () => {
    expect(isKdpTitleProblem({
      reasonCode: "external_catalog_match",
      reason: "Similar Online catalog match; Title is over 95 characters without a subtitle separator (KDP keyword-stuffing risk)",
    })).toBe(true);
  });

  it("leaves plain shared titles with other authors out", () => {
    expect(isKdpTitleProblem({
      reasonCode: "external_catalog_match",
      reason: 'Exact Online catalog match found in Open Library: "The Forgotten Kingdom" by Signe Pike',
    })).toBe(false);
    expect(isKdpTitleProblem({ reasonCode: "similar_market_title", reason: "'Captain Whiskers' is an existing book" })).toBe(false);
  });
});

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
