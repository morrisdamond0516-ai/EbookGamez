/**
 * Amazon KDP "AI-Generated Content" questionnaire answers.
 * Paste into every KDP upload sheet so we don't re-ask.
 *
 * Source: owner-confirmed 2026-12-14 for EbookGamez marketplace uploads.
 */
export const KDP_AI_DISCLOSURE = {
  usedAi: true as const,
  texts: {
    level: "Some sections, with minimal or no editing",
    tools: ["Replit.AI", "image-2.6 sunburst"],
  },
  images: {
    level: "One or a few AI-generated images, with minimal or no editing",
    tools: ["image-2.5 sunburst", "Replit.AI"],
  },
  translations: {
    level: "None",
  },
} as const;

/** Plain-text block for KDP-PASTE / UPLOAD sheets. */
export function formatKdpAiDisclosurePaste(): string {
  const d = KDP_AI_DISCLOSURE;
  return [
    "AI-Generated Content (Amazon KDP questionnaire)",
    "Did you use AI tools in creating texts, images, and/or translations in your book?",
    "  Yes",
    "",
    "Texts",
    `  ${d.texts.level}`,
    "  Which tool(s) did you use to create the AI-generated texts in your work?",
    ...d.texts.tools.map((t) => `    • ${t}`),
    "",
    "Images",
    `  ${d.images.level}`,
    "  Which tool(s) did you use to create the AI-generated images in your work?",
    ...d.images.tools.map((t) => `    • ${t}`),
    "",
    "Translations",
    `  ${d.translations.level}`,
  ].join("\n");
}
