import { describe, expect, it } from "vitest";
import { isPresentableReviewTitle } from "../shared/titleWorkshopReview";

describe("title workshop review titles", () => {
  it("keeps an original title that scored 8.5 or above", () => {
    expect(isPresentableReviewTitle({
      title: "The Map to the Cloud Temple",
      craftScore: 8.9,
      collision: null,
    })).toBe(true);
  });

  it("rejects a title that is already close to a published book", () => {
    expect(isPresentableReviewTitle({
      title: "The Temple That Listens",
      craftScore: 9.1,
      collision: 'NEAR "The temple" (Library of Congress)',
    })).toBe(false);
  });

  it("rejects a title below the craft gate", () => {
    expect(isPresentableReviewTitle({
      title: "A Quiet House",
      craftScore: 8.4,
      collision: null,
    })).toBe(false);
  });
});
