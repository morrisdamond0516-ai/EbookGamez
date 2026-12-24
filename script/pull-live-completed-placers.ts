/**
 * Safely pull live-completed manuscripts into matching LOCAL empty placers.
 *
 * Safety rules:
 * - Match by EXACT full title (trim/case-insensitive) — never by base name, never by draft ID alone
 * - Only update the known local placer id from the report
 * - Skip if local already has substantial content
 * - Skip if live title ≠ local title
 * - Skip if live content is thin
 * - Never rename local title; never insert under live's draft id
 * - After --apply: run pack-quality on each pulled draft (illustration / cover blockers)
 *
 *   node script/run-tsx.mjs script/pull-live-completed-placers.ts
 *   node script/run-tsx.mjs script/pull-live-completed-placers.ts --apply
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import pg from "pg";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq } from "drizzle-orm";
import {
  assessDraftPackQuality,
  formatPackQualityReport,
  type PackQualityResult,
} from "../server/crossPlatformQuality.ts";
import { pullIllustrationAssetsFromLive } from "../server/pullIllustrationAssets.ts";

const APPLY = process.argv.includes("--apply");
const LIVE = (process.env.SYNC_BASE_URL || process.env.REPLIT_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error("ADMIN_PASSWORD required");

type Pair = {
  title: string;
  localId: number;
  localStatus: string;
  localWords: number;
  liveId: number;
  liveStatus: string;
  liveWords: number;
  liveGenre: string;
};

function norm(t: string): string {
  return String(t || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function wordsOf(content: string | null | undefined): number {
  return String(content || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

async function main() {
  const reportPath = path.join(process.cwd(), "tmp", "local-vs-live-waiting-report.json");
  if (!fs.existsSync(reportPath)) {
    console.error("Missing report. Run _tmp-compare-local-vs-live-waiting.ts first.");
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  const pairs: Pair[] = report.autoCompletedOnLiveExactTitle || [];
  console.log({
    apply: APPLY,
    live: LIVE,
    pairs: pairs.length,
  });

  const login = await fetch(`${LIVE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const loginJson = await login.json();
  if (!login.ok || !loginJson.token) {
    console.error("Live login failed", login.status, loginJson);
    process.exit(1);
  }
  const token = loginJson.token as string;

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  const results: Array<Record<string, unknown>> = [];
  let pulled = 0;
  let skipped = 0;
  let failed = 0;

  for (const pair of pairs) {
    const tag = `local#${pair.localId} ← live#${pair.liveId}`;
    try {
      const localRes = await client.query(
        `SELECT id, title, status,
           CASE WHEN content IS NULL OR trim(content) = '' THEN 0
             ELSE array_length(regexp_split_to_array(trim(content), '\\s+'), 1) END AS words,
           cover_url, background_url, outline, description
         FROM draft_ebooks WHERE id = $1`,
        [pair.localId],
      );
      const local = localRes.rows[0];
      if (!local) {
        console.log(`SKIP ${tag} — local id missing`);
        skipped++;
        results.push({ ...pair, action: "skip", reason: "local_missing" });
        continue;
      }
      if (norm(local.title) !== norm(pair.title)) {
        console.log(
          `SKIP ${tag} — local title drifted: "${local.title}" vs expected "${pair.title}"`,
        );
        skipped++;
        results.push({ ...pair, action: "skip", reason: "local_title_mismatch", localTitle: local.title });
        continue;
      }
      if (Number(local.words) >= 3000) {
        console.log(`SKIP ${tag} — local already has ${local.words}w`);
        skipped++;
        results.push({ ...pair, action: "skip", reason: "local_already_has_content", localWords: local.words });
        continue;
      }

      const liveRes = await fetch(`${LIVE}/api/content-studio/drafts/${pair.liveId}`, {
        headers: { "x-admin-token": token },
      });
      if (!liveRes.ok) {
        console.log(`FAIL ${tag} — live fetch ${liveRes.status}`);
        failed++;
        results.push({ ...pair, action: "fail", reason: `live_http_${liveRes.status}` });
        continue;
      }
      const live = await liveRes.json();
      if (norm(live.title || "") !== norm(pair.title) || norm(live.title || "") !== norm(local.title)) {
        console.log(
          `SKIP ${tag} — live title mismatch: live="${live.title}" expected="${pair.title}"`,
        );
        skipped++;
        results.push({
          ...pair,
          action: "skip",
          reason: "live_title_mismatch",
          liveTitle: live.title,
        });
        continue;
      }

      const liveWords = wordsOf(live.content);
      if (liveWords < 5000) {
        console.log(`SKIP ${tag} — live content thin (${liveWords}w)`);
        skipped++;
        results.push({ ...pair, action: "skip", reason: "live_thin", liveWords });
        continue;
      }

      // Prefer keeping a good local cover if live has none
      const coverUrl = live.coverUrl || live.cover_url || local.cover_url || null;
      const backgroundUrl =
        live.backgroundUrl || live.background_url || local.background_url || null;
      const status =
        live.status === "published" || live.status === "ready" ? live.status : "ready";

      const stamp = {
        fingerprint: `live-pull:${pair.liveId}:${liveWords}`,
        syncedAt: new Date().toISOString(),
        productionUrl: LIVE,
        liveDraftId: pair.liveId,
        localDraftId: pair.localId,
        matchedBy: "exact_full_title",
      };
      let description = String(live.description || local.description || "");
      // strip old prod sync then append
      description = description
        .replace(/---PROD_SYNC---[\s\S]*?(?=---|\$)/g, "")
        .replace(/---END_PROD_SYNC---/g, "")
        .trim();
      description =
        (description ? description + "\n\n" : "") +
        `---PROD_SYNC---\n${JSON.stringify(stamp)}\n---END_PROD_SYNC---`;

      console.log(
        `${APPLY ? "PULL" : "DRY"} ${tag} "${pair.title.slice(0, 55)}" ${local.words}w → ${liveWords}w status=${status}`,
      );

      if (APPLY) {
        await client.query(
          `UPDATE draft_ebooks SET
             content = $1,
             outline = COALESCE($2, outline),
             description = $3,
             genre = COALESCE($4, genre),
             topic = COALESCE($5, topic),
             cover_url = COALESCE($6, cover_url),
             background_url = COALESCE($7, background_url),
             pdf_url = COALESCE($8, pdf_url),
             suggested_price = COALESCE($9, suggested_price),
             cover_style_id = COALESCE($10, cover_style_id),
             status = $11,
             published_at = CASE
               WHEN $11 = 'published' THEN COALESCE(published_at, NOW())
               ELSE published_at
             END
           WHERE id = $12
             AND lower(trim(title)) = lower(trim($13))`,
          [
            live.content,
            live.outline || null,
            description,
            live.genre || null,
            live.topic || null,
            coverUrl,
            backgroundUrl,
            live.pdfUrl || live.pdf_url || null,
            live.suggestedPrice || live.suggested_price || null,
            live.coverStyleId || live.cover_style_id || null,
            status,
            pair.localId,
            pair.title,
          ],
        );
        const art = await pullIllustrationAssetsFromLive(live.content, { liveBase: LIVE });
        if (art.total > 0) {
          console.log(
            `  art local#${pair.localId}: ${art.downloaded} dl / ${art.skipped} cached / ${art.failed.length} fail (of ${art.total})`,
          );
        }
      }

      pulled++;
      results.push({
        ...pair,
        action: APPLY ? "pulled" : "would_pull",
        liveWords,
        status,
      });
    } catch (e: any) {
      console.log(`FAIL ${tag}: ${e?.message || e}`);
      failed++;
      results.push({ ...pair, action: "fail", reason: String(e?.message || e) });
    }
  }

  await client.end();

  const qualityResults: PackQualityResult[] = [];
  if (APPLY) {
    const pulledIds = results
      .filter((r) => r.action === "pulled")
      .map((r) => Number(r.localId))
      .filter((id) => Number.isFinite(id));
    console.log(`\n=== Pack quality after pull (${pulledIds.length} drafts) ===`);
    for (const localId of pulledIds) {
      const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, localId)).limit(1);
      if (!draft) continue;
      const q = await assessDraftPackQuality(draft);
      qualityResults.push(q);
      console.log(formatPackQualityReport(q));
      console.log("");
    }
  }

  const qualityFails = qualityResults.filter((q) => !q.pass);
  const outPath = path.join(
    process.cwd(),
    "tmp",
    APPLY ? "pull-live-placers-applied.json" : "pull-live-placers-dryrun.json",
  );
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        apply: APPLY,
        pulled,
        skipped,
        failed,
        qualityFailCount: qualityFails.length,
        qualityResults,
        results,
      },
      null,
      2,
    ),
  );
  if (qualityFails.length) {
    const holdPath = path.join(process.cwd(), "tmp", "pull-live-placers-QUALITY-HOLD.txt");
    fs.writeFileSync(
      holdPath,
      [
        "PULLED BUT QUALITY HOLD — fix before KDP pack",
        "============================================",
        "",
        ...qualityFails.map((q) => formatPackQualityReport(q) + "\n"),
      ].join("\n"),
      "utf8",
    );
    console.log(`\nQUALITY HOLD: ${qualityFails.length} pulled book(s) — see ${holdPath}`);
  }
  console.log(`\nDone. pulled=${pulled} skipped=${skipped} failed=${failed} qualityFails=${qualityFails.length}`);
  console.log(`Report: ${outPath}`);
  if (!APPLY) console.log("Re-run with --apply to write into local DB.");
  if (qualityFails.length) process.exitCode = 2;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
