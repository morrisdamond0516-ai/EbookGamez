/**
 * Before Push to Production uploads a cover or illustration, ask the live site
 * whether that same file is already there. A matching live file is left alone.
 * Live image responses are chunked, so a size header is used only when present.
 */

export function livePublicImagePath(kind: "covers" | "illustrations", filename: string): string {
  const safeName = filename.replace(/\\/g, "/").split("/").pop() || filename;
  return `/objstore/${kind}/${encodeURIComponent(safeName)}`;
}

export async function liveAlreadyHasImage(
  productionUrl: string,
  publicPath: string,
  localBytes: number,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const base = productionUrl.replace(/\/$/, "");
  try {
    const res = await fetchImpl(`${base}${publicPath}`, {
      method: "HEAD",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return false;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("image/")) return false;
    const lengthHeader = res.headers.get("content-length");
    if (lengthHeader) {
      const liveBytes = Number(lengthHeader);
      if (Number.isFinite(liveBytes) && liveBytes > 0 && liveBytes !== localBytes) return false;
    }
    return true;
  } catch {
    return false;
  }
}
