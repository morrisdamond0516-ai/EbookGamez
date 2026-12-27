/**
 * After a live→local pull, download existing coloring-page PNGs so Cursor
 * can show them without GCS. Pages live under live draft IDs; save them
 * under the matching local draft ID used by the reader.
 */
import fs from "fs";
import path from "path";

const LIVE_DEFAULT = (process.env.SYNC_BASE_URL || process.env.COVER_SYNC_BASE_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);

export async function pullColoringPagesFromLive(options: {
  localDraftId: number;
  liveDraftId: number;
  pageCount?: number;
  liveBase?: string;
}): Promise<{ downloaded: number; skipped: number; failed: string[] }> {
  const liveBase = (options.liveBase || LIVE_DEFAULT).replace(/\/$/, "");
  const pageCount = Math.max(1, Math.min(options.pageCount || 30, 80));
  const outDir = path.join(process.cwd(), "uploads", "coloring-pages", String(options.localDraftId));
  fs.mkdirSync(outDir, { recursive: true });

  let downloaded = 0;
  let skipped = 0;
  const failed: string[] = [];

  for (let i = 1; i <= pageCount; i++) {
    const filename = `page-${String(i).padStart(3, "0")}.png`;
    const dest = path.join(outDir, filename);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 500) {
      skipped++;
      continue;
    }
    try {
      const res = await fetch(
        `${liveBase}/objstore/coloring-pages/${options.liveDraftId}/${filename}`,
        { signal: AbortSignal.timeout(90_000) },
      );
      if (res.status === 404) break;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500) throw new Error(`too small (${buf.length})`);
      fs.writeFileSync(dest, buf);
      downloaded++;
    } catch (e: any) {
      failed.push(`${filename}: ${e?.message || e}`);
    }
  }

  return { downloaded, skipped, failed };
}

export function coloringPageCountFromContent(content: string | null | undefined): number {
  const matches = String(content || "").match(/\*\*Page\s+(\d+):\*\*/g);
  return matches?.length || 30;
}
