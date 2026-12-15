---
name: AI quality reviews fail closed
description: Failed or incomplete full-book AI reviews must never be assigned passing scores.
---

An AI quality review only passes when every required book section returns a valid 1–10 score, an explicit pass/fail result, and a nonempty written assessment. Any unavailable, malformed, or missing result blocks the review; never substitute a default passing score.

**Why:** The user requires honest quality judgments about whether a book makes sense and contains inappropriate adult content; a book the AI did not review cannot be represented as approved.

**How to apply:** Preserve fail-closed handling across fiction, nonfiction, and instructional reviews. During generation, review each completed chapter before starting another; stop the book in draft on failure, then keep the final full-book review before publication. Do not change score thresholds or reader pagination measurements without the user's explicit approval.
