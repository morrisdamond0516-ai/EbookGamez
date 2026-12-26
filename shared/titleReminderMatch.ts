/** True when a title-adjustment reminder is an exact published-title collision. */
export function isExactTitleAdjustmentMatch(item: {
  reasonCode?: string | null;
  reason?: string | null;
}): boolean {
  if (item.reasonCode === "exact_market_collision" || item.reasonCode === "internal_duplicate") {
    return true;
  }
  const reason = (item.reason || "").replace(/near-exact/gi, "");
  return /\bExact (?:match|Online catalog match|duplicate)\b/i.test(reason);
}

const KDP_PROBLEM_REASON_CODES = new Set([
  "truncated_or_keyword_stuffed",
  "trademark_risk",
  "bestseller_lookalike",
  "internal_duplicate",
]);

/**
 * True when KDP's own rules are at stake: keyword-stuffed or cut-off titles, trademarks,
 * titles imitating a bestseller, or two of our books with the same title.
 * A plain shared title with another author's book is allowed on KDP, so it is not included.
 */
export function isKdpTitleProblem(item: {
  reasonCode?: string | null;
  reason?: string | null;
}): boolean {
  if (item.reasonCode && KDP_PROBLEM_REASON_CODES.has(item.reasonCode)) return true;
  return /\b(KDP|trademark)/i.test(item.reason || "");
}
