import { describe, expect, it } from "vitest";
import {
  parseReviewedTitleItems,
  TITLE_WORKSHOP_MAX,
} from "../server/applyReviewedTitles";

describe("title workshop apply payload", () => {
  it("accepts 1 to 20 reviewed titles", () => {
    const parsed = parseReviewedTitleItems([
      { id: 12, title: "  Lanterns Over Maple Street  " },
      { id: 18, title: "The Quiet Orchard Gate" },
    ]);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.items).toEqual([
        { id: 12, title: "Lanterns Over Maple Street" },
        { id: 18, title: "The Quiet Orchard Gate" },
      ]);
    }
  });

  it("rejects an empty selection, a blank title, and more than 20 books", () => {
    expect(parseReviewedTitleItems([]).ok).toBe(false);
    expect(parseReviewedTitleItems([{ id: 4, title: "   " }]).ok).toBe(false);
    const tooMany = Array.from({ length: TITLE_WORKSHOP_MAX + 1 }, (_, i) => ({
      id: i + 1,
      title: `Original Title ${i + 1}`,
    }));
    const parsed = parseReviewedTitleItems(tooMany);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toMatch(/20/);
    }
  });
});
