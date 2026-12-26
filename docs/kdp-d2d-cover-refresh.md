# KDP and Draft2Digital Ebook Covers

The 47 export packages in `tmp/kdp-holiday-upload-now`,
`tmp/kdp-kids-upload-now`, and `tmp/kdp-money-priority` now have synchronized
digital cover files:

- `UPLOAD-2-COVER.jpg`
- `ebook/cover-front-kdp.jpg`
- `COVERS/1-DIGITAL-KDP-and-D2D.jpg`

Each file is a 1600 × 2560 sRGB JPEG, KDP's recommended ebook-cover size.
Draft2Digital accepts common image formats and resizes cover images, so the
same file can be used for both ebook upload forms.

No cover artwork was generated. Forty-five covers came from the current
Replit catalog. The packages for **A Carpenter's Quiet Promise** and
**Contraband Constellations** retain their existing exported covers because their current
catalog records did not safely match those package titles.

Square source images were fitted without cropping, so the existing title and
artwork remain intact. A dark matte fills the unused portrait area where
needed. This avoids cutting text off, but the square artwork may look smaller
than a purpose-built portrait cover.

The 20 money-priority folders ranked 21–40 now include EPUBs exported from
their verified published drafts. Five old draft IDs in the upload notes pointed
to unrelated schoolbooks; those notes now reference the matching story drafts.
The four children's-book folders now include D2D paste sheets based on their
existing descriptions, keywords, prices, reading ages, and current BISAC
headings.

This covers ebook uploads only. Paperback and hardcover front images and
full-wrap PDFs were not changed. KDP print covers require book-specific wrap
dimensions based on trim size, page count, and paper. This guide supersedes
older `COVER-DIMENSIONS.txt` crop notes for the three digital cover files
listed above.

The children's D2D category codes were checked against the 2026 BISAC
Juvenile Fiction list: https://www.bisg.org/juvenile-fiction

All 47 EPUB archives passed ZIP, title, chapter, and embedded-cover checks.
Twenty previously present EPUBs had a compressed `mimetype` entry; only those
archive containers were normalized. The SHA-256 hash of every internal file
was unchanged during normalization.
