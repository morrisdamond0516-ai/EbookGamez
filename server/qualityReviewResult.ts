export type AIQualityChunkResult = {
  pass: boolean;
  score: number;
  issues: string[];
  summary: string;
};

export type AggregatedAIQualityResult = {
  pass: boolean;
  issues: string[];
  summary: string;
};

/** Parse and validate one AI quality-review response; incomplete responses are errors. */
export function parseAIQualityChunkResult(raw: string): AIQualityChunkResult {
  const cleaned = raw.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  if (!cleaned) throw new Error("AI quality review returned an empty response");

  const parsed: unknown = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("AI quality review returned an invalid response");
  }

  const result = parsed as Record<string, unknown>;
  if (typeof result.pass !== "boolean") {
    throw new Error("AI quality review did not return a pass/fail result");
  }
  if (
    typeof result.score !== "number" ||
    !Number.isFinite(result.score) ||
    result.score < 1 ||
    result.score > 10
  ) {
    throw new Error("AI quality review did not return a valid 1–10 score");
  }
  if (typeof result.summary !== "string" || !result.summary.trim()) {
    throw new Error("AI quality review did not return an assessment");
  }
  if (
    result.issues !== undefined &&
    (!Array.isArray(result.issues) ||
      !result.issues.every((issue) => typeof issue === "string"))
  ) {
    throw new Error("AI quality review returned an invalid issue list");
  }

  return {
    pass: result.pass,
    score: result.score,
    issues: (result.issues as string[] | undefined) ?? [],
    summary: result.summary.trim(),
  };
}

/**
 * Aggregate completed AI reviews. Any failed/unreviewed section blocks the result;
 * it must never receive an invented passing score.
 */
export function aggregateAIQualityReviewResults(
  results: AIQualityChunkResult[],
  failedSections: string[],
  minimumScore: number,
  reviewLabel: string,
): AggregatedAIQualityResult {
  const issues = results.flatMap((result) => result.issues);

  if (failedSections.length > 0) {
    const sections = failedSections.join(", ");
    issues.push(`${reviewLabel} review incomplete for: ${sections}. Retry the review before publishing.`);
    return {
      pass: false,
      issues,
      summary: `${reviewLabel} review incomplete. The book was not fully reviewed, so it cannot pass.`,
    };
  }

  if (results.length === 0) {
    issues.push(`${reviewLabel} review was not completed.`);
    return {
      pass: false,
      issues,
      summary: `${reviewLabel} review incomplete. No AI review results were received.`,
    };
  }

  const averageScore =
    Math.round(
      (results.reduce((total, result) => total + result.score, 0) / results.length) * 10,
    ) / 10;
  const allChunksPassed = results.every((result) => result.pass);
  const pass = allChunksPassed && averageScore >= minimumScore;
  const summary =
    results.length === 1
      ? results[0].summary
      : `Average score ${averageScore}/10 across ${results.length} reviewed sections. ${results[results.length - 1].summary}`;

  return { pass, issues, summary };
}
