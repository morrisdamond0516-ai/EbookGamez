import { describe, expect, it } from "vitest";
import {
  chooseCatalogBookForRename,
  coverTitleStateFromChangeLog,
  reconcileRemindersWithCurrentTitles,
  titlesMatch,
} from "../server/coverReviewFollowThrough";

describe("Cover Review title reminder follow-through", () => {
  it("drops a reminder after the draft title has already changed", () => {
    const result = reconcileRemindersWithCurrentTitles(
      [
        {
          draftId: 716,
          title: "Old Contraband Title",
          status: "published",
          genre: "Science Fiction",
        },
      ],
      [{ id: 716, title: "Contraband Constellations", status: "published", genre: "Science Fiction" }],
    );
    expect(result.items).toEqual([]);
    expect(result.removedDraftIds).toEqual([716]);
  });

  it("keeps a reminder when the current title still matches, and refreshes status text", () => {
    const result = reconcileRemindersWithCurrentTitles(
      [
        {
          draftId: 12,
          title: "The Midnight Librarian",
          status: "draft",
          genre: "Fantasy",
        },
      ],
      [{ id: 12, title: "The Midnight Librarian", status: "published", genre: "Fantasy" }],
    );
    expect(result.removedDraftIds).toEqual([]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].status).toBe("published");
  });

  it("does not treat When Panic Crests as a replacement for Calm Without Shame", () => {
    expect(
      titlesMatch(
        "Calm Without Shame: A CBT Workbook of Grounding Scripts and Anxiety Worksheets",
        "When Panic Crests: Grounding Scripts and CBT for Anxiety",
      ),
    ).toBe(false);
  });
});

describe("Cover Review cover-title follow-through", () => {
  it("keeps a book waiting when the title changed after the last cover save", () => {
    const state = coverTitleStateFromChangeLog([
      { draftId: 726, field: "cover_url", id: 10 },
      { draftId: 726, field: "title", id: 20 },
    ]);
    expect(state.pendingIds).toEqual([726]);
    expect(state.doneIds).toEqual([]);
  });

  it("clears Change Cover Title after a newer cover is saved", () => {
    const state = coverTitleStateFromChangeLog([
      { draftId: 726, field: "title", id: 20 },
      { draftId: 726, field: "cover_url", id: 30 },
    ]);
    expect(state.pendingIds).toEqual([]);
    expect(state.doneIds).toEqual([726]);
  });
});

describe("published rename catalog target", () => {
  it("renames only the catalog book linked to this draft", () => {
    const choice = chooseCatalogBookForRename(
      [
        { id: 10, title: "Shared Old Title", sourceDraftId: 716 },
        { id: 11, title: "Shared Old Title", sourceDraftId: 849 },
      ],
      716,
      "Shared Old Title",
      "Contraband Constellations",
    );
    expect(choice).toEqual({ id: 10 });
  });

  it("does not rename a different linked book that only shares the old title", () => {
    const choice = chooseCatalogBookForRename(
      [{ id: 11, title: "Shared Old Title", sourceDraftId: 849 }],
      716,
      "Shared Old Title",
      "Contraband Constellations",
    );
    expect(choice).toEqual({ skip: "No linked catalog book was found for this rename." });
  });

  it("uses one unlinked catalog book with the old title when this draft has no link yet", () => {
    const choice = chooseCatalogBookForRename(
      [{ id: 22, title: "Shared Old Title", sourceDraftId: null }],
      716,
      "Shared Old Title",
      "Contraband Constellations",
    );
    expect(choice).toEqual({ id: 22 });
  });

  it("skips the rename when two unlinked catalog books share the old title", () => {
    const choice = chooseCatalogBookForRename(
      [
        { id: 22, title: "Shared Old Title", sourceDraftId: null },
        { id: 23, title: "Shared Old Title", sourceDraftId: null },
      ],
      716,
      "Shared Old Title",
      "Contraband Constellations",
    );
    expect(choice).toEqual({ skip: "More than one unlinked catalog book still has the old title." });
  });
});
