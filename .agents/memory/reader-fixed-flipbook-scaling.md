---
name: Fixed-size flipbook reader scaling
description: Book reader HTMLFlipBook must stay locked to 500x680 fixed geometry and scale via CSS transform.
---

Keep `HTMLFlipBook` locked to `size="fixed"` at the exact `PAGE_WIDTH_PX` × `PAGE_HEIGHT_PX` (500×680) geometry that `shared/readerPageSplit.ts` paginates for, and scale the spread proportionally via CSS `transform: scale(...)` when the viewport is smaller.

**Why:** Using `size="stretch"` changes each page's pixel box (up to 550×748 on wide desktops, down to <450×600 on narrow windows) while body typography stays fixed at 12.5px. Wide monitors get ~110–140px of empty bottom whitespace on every page, and narrow windows clip dialogue off the bottom — which made earlier attempts to raise line caps cause overflow.

**How to apply:** Whenever changing `book-reader.tsx`, `flipbook-preview.tsx`, or `shared/readerPageSplit.ts`, keep the flipbook box strictly `size="fixed"` (`autoSize={false}`) and never allow post-pagination merge/repair passes to exceed `maxLines`.

**Standing user lock (confirmed 2026-12-14):** The user confirmed pagination is perfect across novels, Christmas books, activity books, and journals and explicitly instructed that pagination measurements (`LOCKED_READER_PAGINATION_SPEC`) must NEVER be altered without their explicit approval. Automated tests in `tests/readerPageSplit.test.ts` enforce the exact approved values.
