import { describe, expect, it } from "vitest";
import {
  canMatchPreviousSyncTitle,
  choosePreviousTitleFallback,
  findExactTitleRecord,
} from "../shared/draftSyncTitleMatch";

const localBooks = [
  {
    id: 721,
    title: "When Panic Crests: Grounding Scripts and CBT for Anxiety",
    previousTitles: [
      "The Anxiety Toolkit",
      "Calm Without Shame: A CBT Workbook of Grounding Scripts and Anxiety Worksheets",
    ],
  },
  {
    id: 900,
    title: "Calm Without Shame: A CBT Workbook of Grounding Scripts and Anxiety Worksheets",
    previousTitles: [],
  },
  {
    id: 716,
    title: "Contraband Constellations",
    previousTitles: ["When the Stars Go Dark"],
  },
  {
    id: 901,
    title: "When the Stars Go Dark",
    previousTitles: [],
  },
];

describe("draft sync title matching", () => {
  it("prefers the exact current title over a reused previous title", () => {
    const exact = findExactTitleRecord(
      localBooks,
      "When Panic Crests: Grounding Scripts and CBT for Anxiety",
    );
    expect(exact?.id).toBe(721);

    const fallback = choosePreviousTitleFallback({
      incomingTitle: "When Panic Crests: Grounding Scripts and CBT for Anxiety",
      previousTitles: [
        "The Anxiety Toolkit",
        "Calm Without Shame: A CBT Workbook of Grounding Scripts and Anxiety Worksheets",
      ],
      localRecords: localBooks,
      reservedCurrentTitles: [
        "When Panic Crests: Grounding Scripts and CBT for Anxiety",
        "Calm Without Shame: A CBT Workbook of Grounding Scripts and Anxiety Worksheets",
      ],
    });
    expect(fallback).toBeUndefined();
  });

  it("does not steal Calm Without Shame when When Panic Crests is missing locally", () => {
    const localWithoutPanic = localBooks.filter((row) => row.id !== 721);
    expect(
      canMatchPreviousSyncTitle({
        incomingTitle: "When Panic Crests: Grounding Scripts and CBT for Anxiety",
        previousTitle: "Calm Without Shame: A CBT Workbook of Grounding Scripts and Anxiety Worksheets",
        localRecords: localWithoutPanic,
        reservedCurrentTitles: [
          "When Panic Crests: Grounding Scripts and CBT for Anxiety",
          "Calm Without Shame: A CBT Workbook of Grounding Scripts and Anxiety Worksheets",
        ],
      }),
    ).toBe(false);
  });

  it("does not steal a reused When the Stars Go Dark row when Contraband Constellations already exists", () => {
    expect(
      canMatchPreviousSyncTitle({
        incomingTitle: "Contraband Constellations",
        previousTitle: "When the Stars Go Dark",
        localRecords: localBooks,
      }),
    ).toBe(false);
  });

  it("still matches a leftover pre-rename copy of the same book", () => {
    const leftover = [
      {
        id: 716,
        title: "When the Stars Go Dark",
        previousTitles: ["Afterlight: The Astronaut Who Brought Back the Missing Sky"],
      },
    ];
    const fallback = choosePreviousTitleFallback({
      incomingTitle: "Contraband Constellations",
      previousTitles: ["When the Stars Go Dark"],
      localRecords: leftover,
      reservedCurrentTitles: ["Contraband Constellations"],
    });
    expect(fallback?.record.id).toBe(716);
  });
});
