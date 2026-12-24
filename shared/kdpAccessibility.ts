/**
 * Amazon KDP "Accessibility Features" questionnaire (eBook Content tab).
 * Helps readers see accessibility info on the product detail page.
 *
 * Question: Are your images accessible?
 * (About informative interior images — NOT the cover.)
 *
 * Options Amazon shows:
 * 1. I don't know if my informative images include alternative text and/or extended description.
 * 2. None of my informative images include alternative text and/or extended description.
 * 3. Some informative images include alternative text and/or extended description.
 * 4. All informative images include alternative text and/or extended description.
 *
 * EbookGamez distribution EPUBs (`server/epubGenerator.ts`) put illustration
 * captions into the <img alt="..."> attribute for [ILLUSTRATION: url | caption] markers.
 */
export const KDP_ACCESSIBILITY_IMAGE_OPTIONS = {
  unknown:
    "I don't know if my informative images include alternative text and/or extended description.",
  none: "None of my informative images include alternative text and/or extended description.",
  some: "Some informative images include alternative text and/or extended description.",
  all: "All informative images include alternative text and/or extended description.",
} as const;

export type KdpAccessibilityImageAnswer = keyof typeof KDP_ACCESSIBILITY_IMAGE_OPTIONS;

/**
 * Pick the honest KDP answer for a manuscript.
 * - Illustrated kids / visual books with captioned ILLUSTRATION markers → "all"
 * - Text-only novels (no informative interior art) → "unknown" (no informative images to certify)
 */
export function resolveKdpAccessibilityImageAnswer(input: {
  genre?: string | null;
  content?: string | null;
  hasInformativeImages?: boolean;
}): KdpAccessibilityImageAnswer {
  const content = input.content || "";
  const hasResolvedIllust =
    input.hasInformativeImages === true ||
    /\[ILLUSTRATION:\s*\/(?:objstore|uploads)\//i.test(content) ||
    /!\[([^\]]+)\]\((\/(?:objstore|uploads)|https?:)/i.test(content);

  if (!hasResolvedIllust) return "unknown";

  // Our EPUB generator writes caption → alt for ILLUSTRATION markers with | captions
  const withCaption = (content.match(/\[ILLUSTRATION:\s*\/[^|\]]+\|/gi) || []).length;
  const totalResolved = (content.match(/\[ILLUSTRATION:\s*\//gi) || []).length;
  if (totalResolved > 0 && withCaption >= totalResolved) return "all";
  if (withCaption > 0) return "some";
  return "none";
}

export function formatKdpAccessibilityPaste(answer: KdpAccessibilityImageAnswer): string {
  const label = KDP_ACCESSIBILITY_IMAGE_OPTIONS[answer];
  return [
    "Accessibility Features (Amazon KDP — eBook Content)",
    "Are your images accessible?",
    `  → SELECT: ${label}`,
    "",
    "Notes:",
    "  • This is about informative INTERIOR images (illustrations, diagrams) — not the cover.",
    "  • Our EPUB puts illustration captions into image alt text when markers use: [ILLUSTRATION: /path | caption]",
    "  • Text-only books (no interior art): use the “I don’t know…” option.",
  ].join("\n");
}

export function formatKdpAccessibilityPasteForDraft(draft: {
  genre?: string | null;
  content?: string | null;
}): string {
  return formatKdpAccessibilityPaste(resolveKdpAccessibilityImageAnswer(draft));
}
