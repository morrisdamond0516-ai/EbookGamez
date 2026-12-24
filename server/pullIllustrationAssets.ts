/**
 * After a live→local manuscript pull, download referenced illustration files
 * into uploads/illustrations/ so Cursor admin preview / local reader can show them
 * without GCS credentials.
 */
import fs from "fs";
import path from "path";

const LIVE_DEFAULT = (process.env.SYNC_BASE_URL || process.env.COVER_SYNC_BASE_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);

export function extractIllustrationFilenames(content: string | null | undefined): string[] {
  const matches = [...String(content || "").matchAll(/\/(?:objstore|uploads)\/illustrations\/([^\s|"'\]]+)/gi)];
  return [...new Set(matches.map((m) => m[1]).filter(Boolean))];
}

export async function pullIllustrationAssetsFromLive(
  content: string | null | undefined,
  options?: { liveBase?: string; concurrency?: number },
): Promise<{ total: number; downloaded: number; skipped: number; failed: string[] }> {
  const filenames = extractIllustrationFilenames(content);
  const liveBase = (options?.liveBase || LIVE_DEFAULT).replace(/\/$/, "");
  const concurrency = Math.max(1, Math.min(options?.concurrency ?? 4, 8));
  const outDir = path.join(process.cwd(), "uploads", "illustrations");
  fs.mkdirSync(outDir, { recursive: true });

  let downloaded = 0;
  let skipped = 0;
  const failed: string[] = [];
  let i = 0;

  async function one(filename: string) {
    const dest = path.join(outDir, filename);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 500) {
      skipped++;
      return;
    }
    try {
      const res = await fetch(`${liveBase}/objstore/illustrations/${encodeURIComponent(filename)}`, {
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500) throw new Error(`too small (${buf.length})`);
      fs.writeFileSync(dest, buf);
      downloaded++;
    } catch (e: any) {
      failed.push(`${filename}: ${e?.message || e}`);
    }
  }

  const queue = [...filenames];
  const workers = Array.from({ length: concurrency }, async () => {
    while (i < queue.length) {
      const fn = queue[i++];
      await one(fn);
    }
  });
  await Promise.all(workers);

  return { total: filenames.length, downloaded, skipped, failed };
}
