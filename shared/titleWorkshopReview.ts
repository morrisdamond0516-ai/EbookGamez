/** A review title may be shown and applied only after craft and originality both pass. */
export function isPresentableReviewTitle(item: {
  title?: string | null;
  craftScore?: number | null;
  collision?: string | null;
}): boolean {
  const title = (item.title || "").trim();
  if (!title) return false;
  if (Number(item.craftScore) < 8.5) return false;
  if ((item.collision || "").trim()) return false;
  return true;
}
