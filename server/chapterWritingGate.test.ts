import { describe, expect, it, vi } from "vitest";
import {
  ChapterWritingReviewBlockedError,
  requirePassingChapterReview,
} from "./chapterWritingGate";

const passingReview = {
  pass: true,
  score: 8,
  issues: [],
  summary: "The chapter is coherent and suitable.",
};

describe("chapter writing quality gate", () => {
  it("allows the next chapter only after a valid passing review", async () => {
    const review = vi.fn().mockResolvedValue(passingReview);

    await expect(requirePassingChapterReview(review, 1)).resolves.toEqual(passingReview);
    expect(review).toHaveBeenCalledOnce();
  });

  it("stops before the next chapter when the review score fails", async () => {
    const review = vi.fn().mockResolvedValue({
      ...passingReview,
      pass: false,
      score: 5,
      issues: ["The chapter's reasoning is incoherent."],
    });

    await expect(requirePassingChapterReview(review, 3)).rejects.toThrow(
      ChapterWritingReviewBlockedError,
    );
    await expect(requirePassingChapterReview(review, 3)).rejects.toThrow(
      /stopped before the next chapter/,
    );
  });

  it("stops before the next chapter when the AI review errors", async () => {
    const review = vi.fn().mockRejectedValue(new Error("invalid JSON"));

    await expect(requirePassingChapterReview(review, 2)).rejects.toThrow(
      /review could not be completed/,
    );
  });

  it("does not accept a high score if the reviewer explicitly fails the chapter", async () => {
    const review = vi.fn().mockResolvedValue({
      ...passingReview,
      pass: false,
      score: 9,
    });

    await expect(requirePassingChapterReview(review, 4)).rejects.toThrow(
      ChapterWritingReviewBlockedError,
    );
  });
});
