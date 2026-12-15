import { describe, expect, it } from "vitest";
import {
  aggregateAIQualityReviewResults,
  parseAIQualityChunkResult,
} from "./qualityReviewResult";

describe("AI quality review result handling", () => {
  it("parses a complete review response, including fenced JSON", () => {
    expect(
      parseAIQualityChunkResult(
        '```json\n{"pass":true,"score":8,"issues":[],"summary":"Clear and coherent."}\n```',
      ),
    ).toEqual({
      pass: true,
      score: 8,
      issues: [],
      summary: "Clear and coherent.",
    });
  });

  it("rejects malformed, missing, and out-of-range scores instead of inventing a score", () => {
    expect(() => parseAIQualityChunkResult("not json")).toThrow();
    expect(() =>
      parseAIQualityChunkResult(
        '{"pass":true,"issues":[],"summary":"Looks good."}',
      ),
    ).toThrow(/valid 1–10 score/);
    expect(() =>
      parseAIQualityChunkResult(
        '{"pass":true,"score":11,"issues":[],"summary":"Looks good."}',
      ),
    ).toThrow(/valid 1–10 score/);
  });

  it("blocks a book when any section was not successfully reviewed", () => {
    const result = aggregateAIQualityReviewResults(
      [
        {
          pass: true,
          score: 9,
          issues: [],
          summary: "The reviewed section is strong.",
        },
      ],
      ["part 2/2"],
      6,
      "Writing quality",
    );

    expect(result.pass).toBe(false);
    expect(result.summary).toContain("not fully reviewed");
    expect(result.issues.join(" ")).toContain("part 2/2");
  });

  it("requires both the score threshold and the AI's explicit pass result", () => {
    const result = aggregateAIQualityReviewResults(
      [
        {
          pass: false,
          score: 8,
          issues: ["The book contains a serious continuity problem."],
          summary: "A significant issue remains.",
        },
      ],
      [],
      6,
      "Writing quality",
    );

    expect(result.pass).toBe(false);
    expect(result.issues).toContain("The book contains a serious continuity problem.");
  });
});
