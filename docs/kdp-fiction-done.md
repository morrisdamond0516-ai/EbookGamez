# KDP Fiction — DONE definition (frozen)

Use this checklist only. Monthly scans must not invent new polish beyond this list unless you explicitly expand it.

## Cover / manuscript separation (Amazon G6GTK3T3NUHKLEFX)

KDP wants **two separate uploads** for Kindle:

1. **Marketing cover** — JPG uploaded in the Cover Image slot (`ebook/cover-front-kdp.jpg`, 1600×2560). Used on the Amazon detail page.
2. **Manuscript** — EPUB uploaded in the Manuscript slot. Must include an **internal cover IMAGE** declared in the OPF (`properties="cover-image"`).

**Do not** add an HTML/XHTML cover page (`cover.xhtml`) in the EPUB spine. Amazon: that can double the cover or fail conversion.

Paperback is a third path: interior PDF + wrap PDF (or Cover Creator), never the ebook JPG as a wrap.

## In scope (fiction batch)

See `shared/kdpQueues.ts` → `KDP_UPLOAD_NOW` and `tmp/kdp-upload-now/MASTER-LIST.txt`.

## DONE = upload-ready when all are true

1. Full manuscript ending is present (not mid-book “see next chapter”).
2. EPUB exports and validates:
   - `cover-image` declared in OPF (JPEG present)
   - **no** `cover.xhtml` / `cover-page` in manifest or spine
   - no leftover `[Illustration: …]` caption placeholders for missing art
3. Marketing cover is separate FRONT-ONLY JPG at 1600×2560 (`cover-front-kdp.jpg`).
4. Listing sheet exists: description, ≤3 categories, exactly 7 keywords.
5. AI-generated text and images will be disclosed on KDP.
6. Title on cover / form / manuscript are the same book (no ID mismatch).
7. Author field is a person/imprint name — **never** a website URL.

## NOT required for DONE

- Line-by-line copyedit
- Expert medical/DIY review (these are fiction)
- Regenerating chapters that already have endings
- Matching outline chapter count exactly if the story is complete

## HOLD (do not monthly “fix”)

Plumbing, HVAC, coloring books, health/DIY guidance titles, incomplete Ready schoolbooks — reopen only when you choose one.

## After Amazon review

Only fix what KDP actually rejects or warns on. Do not reopen the whole library.
