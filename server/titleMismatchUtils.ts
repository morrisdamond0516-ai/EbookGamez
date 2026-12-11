/**
 * Utilities for the /api/content-studio/title-mismatches endpoint.
 * Extracted so they can be unit-tested independently of the Express layer.
 */

/**
 * Extract the first H1 heading from content.
 * Handles:
 *   - Markdown:  # Some Title
 *   - HTML:      <h1>Some Title</h1>  or  <h1 class="...">Some Title</h1>
 */
export function extractFirstH1(content: string): string | null {
  // Try markdown-style first: line starting with exactly one # then a space
  const mdMatch = content.match(/^#{1}\s+(.+?)(?:\s+#+)?$/m);
  if (mdMatch) return mdMatch[1].trim();

  // Try HTML-style: <h1 ...>...</h1>  (single-line, case-insensitive)
  const htmlMatch = content.match(/<h1(?:\s[^>]*)?>([^<]+)<\/h1>/i);
  if (htmlMatch) return htmlMatch[1].trim();

  return null;
}

/**
 * Replace the first H1 (markdown `# Title` or HTML `<h1>Title</h1>`) with a new title.
 * Used when the admin changes a draft's title so the book text heading follows (admin's decision wins).
 * Returns the content unchanged when there is no H1.
 */
export function replaceFirstH1(content: string, newTitle: string): string {
  if (!content) return content;
  const mdRe = /^#{1}\s+(.+?)(?:\s+#+)?$/m;
  if (mdRe.test(content)) return content.replace(mdRe, () => `# ${newTitle}`);
  const htmlRe = /(<h1(?:\s[^>]*)?>)([^<]+)(<\/h1>)/i;
  if (htmlRe.test(content)) return content.replace(htmlRe, (_m, open, _t, close) => `${open}${newTitle}${close}`);
  return content;
}

/**
 * Replace the title line in an outline (`## Title` then `**Old Title**`) so the outline, the book text and the
 * quality gate's "does the title match the premise" check all agree after an admin rename.
 */
export function replaceOutlineTitle(outline: string | null | undefined, newTitle: string): string | null | undefined {
  if (!outline) return outline;
  const re = /(##\s*Title\s*\n+\s*\*\*)(.+?)(\*\*)/i;
  if (!re.test(outline)) return outline;
  return outline.replace(re, (_m, a, _old, c) => `${a}${newTitle}${c}`);
}

/**
 * Normalize a title string for comparison:
 * lowercase, collapse internal whitespace, trim edges.
 */
export function normalizeTitle(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Return true when the stored title and the H1 in the content differ
 * (after normalization).
 */
export function isTitleMismatch(storedTitle: string, h1: string): boolean {
  return normalizeTitle(storedTitle) !== normalizeTitle(h1);
}

/**
 * Short marketing H1 vs long stored title (e.g. "Mastering Micro" / full subtitle).
 * Allows publish when one normalized title is a prefix of the other at a word boundary.
 */
export function isAcceptableTitleH1Variance(storedTitle: string, h1: string): boolean {
  if (!isTitleMismatch(storedTitle, h1)) return true;
  const a = normalizeTitle(storedTitle);
  const b = normalizeTitle(h1);
  if (a.length < 8 || b.length < 8) return false;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (!longer.startsWith(shorter)) return false;
  const next = longer.charAt(shorter.length);
  return next === "" || next === ":" || next === " " || next === "-";
}
