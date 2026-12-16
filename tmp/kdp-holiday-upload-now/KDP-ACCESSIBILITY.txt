# Amazon KDP — Accessibility Features (EbookGamez)

Shown on the eBook **Content** tab. Appears on the book’s Amazon detail page (can take up to ~72 hours).

Code source of truth: `shared/kdpAccessibility.ts`.

## Question

**Are your images accessible?**  
(About **informative interior** images — illustrations, diagrams, maps — **not** the cover.)

### Options

1. I don't know if my informative images include alternative text and/or extended description.
2. None of my informative images include alternative text and/or extended description.
3. Some informative images include alternative text and/or extended description.
4. All informative images include alternative text and/or extended description.

## What to select for EbookGamez packs

| Book type | Select |
|---|---|
| Kids / illustrated (`[ILLUSTRATION: /path \| caption]`) | **All informative images include alternative text…** (our EPUB puts captions into `alt`) |
| Text-only YA/fiction (no interior art) | **I don't know…** |

### Christmas books

- #882 *A Snowy Christmas Wish* (YA, no interior art) → **I don't know…**
- #883 *The Night Santa Lost His Glasses* (illustrated) → **All…**
- #884 *The Christmas Chronicles of Starry Pines* (illustrated) → **All…**

## Why

`server/epubGenerator.ts` embeds markers as:

```html
<img src="..." alt="caption text" />
```

when the manuscript uses `[ILLUSTRATION: /objstore/... | caption description]`.
