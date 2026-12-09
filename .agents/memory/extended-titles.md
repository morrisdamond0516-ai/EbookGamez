---
name: Extended titles are distinct books
description: Domain rule that books sharing a base title with different extended titles and different content are separate books, not duplicates.
---

Books that share the same base title can still be different books when they have different extended titles and different content.

**Why:** The user confirmed that several books in the catalog share a base title with different extended titles and distinct manuscripts, so collapsing or deduplicating by base title alone would wrongly merge separate books.

**How to apply:** Whenever comparing, matching, deduplicating, or syncing `draft_ebooks` or `books` rows, always compare the full title (including any extended title/subtitle) and verify manuscript content before treating two records as the same book.
