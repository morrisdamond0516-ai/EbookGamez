import { describe, expect, it } from "vitest";
import {
  isRetiredDuplicateStatus,
  retiredDuplicateRenameMessage,
} from "../shared/retiredDuplicateDraft";

describe("retired duplicate drafts", () => {
  it("recognizes the parked leftover status", () => {
    expect(isRetiredDuplicateStatus("duplicate")).toBe(true);
    expect(isRetiredDuplicateStatus("published")).toBe(false);
    expect(isRetiredDuplicateStatus("draft")).toBe(false);
  });

  it("points a rename at the published original when the marker is present", () => {
    expect(
      retiredDuplicateRenameMessage(
        '---DUPLICATE_OF---\n{"originalId":717,"originalTitle":"Readathon Rivals on Paper Street"}\n',
      ),
    ).toContain("#717");
  });
});
