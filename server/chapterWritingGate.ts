import type { AIQualityChunkResult } from "./qualityReviewResult";

export class ChapterWritingReviewBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChapterWritingReviewBlockedError";
  }
}

/**
 * Require a successful AI review before the writing pipeline generates another
 * chapter. Review transport/format failures are blocked just like low scores.
 */
export async function requirePassingChapterReview(
  review: () => Promise<AIQualityChunkResult>,
  chapterNumber: number,
  minimumScore = 6,
): Promise<AIQualityChunkResult> {
  let result: AIQualityChunkResult;
  try {
    result = await review();
  } catch (err) {
    console.error(
      `[Chapter Quality] Chapter ${chapterNumber} review call threw:`,
      err instanceof Error ? err.message : err,
    );
    throw new ChapterWritingReviewBlockedError(
      `Chapter ${chapterNumber} review could not be completed. Generation stopped before the next chapter to avoid spending more on an unreviewed book.`,
    );
  }

  if (!result.pass || result.score < minimumScore) {
    const details = result.issues.length > 0 ? ` ${result.issues.join(" ")}` : "";
    throw new ChapterWritingReviewBlockedError(
      `Chapter ${chapterNumber} did not pass its writing-quality review (${result.score}/10). Generation stopped before the next chapter.${details}`,
    );
  }

  return result;
}
