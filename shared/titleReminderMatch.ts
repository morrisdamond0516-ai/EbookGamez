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
