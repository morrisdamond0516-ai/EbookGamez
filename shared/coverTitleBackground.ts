/** True when the saved file is untitled cover art, not a finished titled cover. */
export function isCleanCoverBackgroundUrl(url?: string | null): boolean {
  if (!url) return false;
  const name = (url.split("?")[0].split("/").pop() || "").toLowerCase();
  return (
    name.startsWith("ai-bg-") ||
    name.startsWith("bg-") ||
    name.startsWith("opt-in-ai-bg-")
  );
}

export function hasCleanCoverBackground(draft: {
  backgroundUrl?: string | null;
}): boolean {
  return isCleanCoverBackgroundUrl(draft.backgroundUrl);
}
