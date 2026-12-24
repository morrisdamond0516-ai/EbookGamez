/**
 * Make Cursor a full backup of live Content Studio / storefront books.
 *
 * Safety:
 * - Match by EXACT full title only (never draft ID, never short base name)
 * - If local already has that exact title → update content only if local is thin
 * - If local missing exact title → INSERT new local draft (auto id; never reuse live id)
 * - Catalog: ensure a books row exists for each live visible book, linked to the local draft
 *
 *   node script/run-tsx.mjs script/backup-pull-all-live-books.ts
 *   node script/run-tsx.mjs script/backup-pull-all-live-books.ts --apply
 *   node script/run-tsx.mjs script/backup-pull-all-live-books.ts --apply --quality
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

const APPLY = process.argv.includes("--apply");
const RUN_QUALITY = process.argv.includes("--quality");
const LIVE = (process.env.SYNC_BASE_URL || process.env.REPLIT_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);
const password = process.env.ADMIN_PASSWORD;
if (!password) throw new Error("ADMIN_PASSWORD required");

function norm(t: string): string {
  return String(t || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function wordsOf(s: string | null | undefined): number {
  return String(s || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function stripProdSync(desc: string): string {
  return String(desc || "")
    .replace(/---PROD_SYNC---[\s\S]*?(?=---|\$)/g, "")
    .replace(/---END_PROD_SYNC---/g, "")
    .trim();
}

async function main() {
  console.log({ apply: APPLY, live: LIVE });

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

  const listRes = await fetch(`${LIVE}/api/content-studio/drafts?status=all&limit=5000`, {
    headers: { "x-admin-token": token },
  });
  if (!listRes.ok) {
    console.error("Live drafts list failed", listRes.status);
    process.exit(1);
  }
  const liveListRaw = await listRes.json();
  const liveList: any[] = Array.isArray(liveListRaw) ? liveListRaw : liveListRaw.drafts || [];

  // Substantial live manuscripts only (skip failed empty shells)
  const liveSubstantial = liveList.filter((d) => {
    const words = Number(d.contentWordCount || 0);
    const status = String(d.status || "");
    if (status === "failed") return false;
    return words >= 5000 || ["published", "ready"].includes(status);
  });

  let liveBooks: any[] = [];
  try {
    const br = await fetch(`${LIVE}/api/books?limit=2000`);
    if (br.ok) {
      const j = await br.json();
      liveBooks = (j.books || j || []).filter((b: any) => b && b.title);
    }
  } catch (e: any) {
    console.warn("Live catalog fetch failed:", e?.message || e);
  }

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  const localDrafts = await client.query(`
    SELECT id, title, status,
      CASE WHEN content IS NULL OR trim(content)='' THEN 0
        ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words,
      cover_url, background_url
    FROM draft_ebooks
  `);
  const localByTitle = new Map<string, any>();
  for (const r of localDrafts.rows) {
    const k = norm(r.title);
    // Prefer the row with more words if duplicate exact titles somehow exist
    const prev = localByTitle.get(k);
    if (!prev || Number(r.words) > Number(prev.words)) localByTitle.set(k, r);
  }

  const localBooks = await client.query(`SELECT id, title, source_draft_id, visible FROM books`);
  const localBookByTitle = new Map<string, any>();
  for (const r of localBooks.rows) localBookByTitle.set(norm(r.title), r);

  const missingTitles: any[] = [];
  const thinLocal: any[] = [];
  const alreadyOk: any[] = [];

  for (const d of liveSubstantial) {
    const title = String(d.title || "").trim();
    if (!title) continue;
    const words = Number(d.contentWordCount || 0);
    if (words < 5000 && d.status !== "published" && d.status !== "ready") continue;

    const local = localByTitle.get(norm(title));
    if (!local) {
      missingTitles.push({
        liveId: d.id,
        title,
        status: d.status,
        words,
        genre: d.genre,
      });
    } else if (Number(local.words) < 3000 && words >= 5000) {
      thinLocal.push({
        liveId: d.id,
        localId: local.id,
        title,
        localWords: Number(local.words),
        liveWords: words,
        status: d.status,
      });
    } else {
      alreadyOk.push({ liveId: d.id, localId: local.id, title, words: Number(local.words) });
    }
  }

  console.log("\n=== INVENTORY ===");
  console.log({
    liveSubstantial: liveSubstantial.length,
    liveCatalogBooks: liveBooks.length,
    localDrafts: localDrafts.rows.length,
    alreadyOk: alreadyOk.length,
    missingExactTitles: missingTitles.length,
    thinLocalNeedingFill: thinLocal.length,
  });
  console.log("\nMissing on Cursor (exact title):");
  for (const m of missingTitles) {
    console.log(`  live#${m.liveId} [${m.status}] ${m.words}w | ${m.title.slice(0, 70)}`);
  }
  if (thinLocal.length) {
    console.log("\nThin local needing fill:");
    for (const m of thinLocal) {
      console.log(
        `  local#${m.localId} ← live#${m.liveId} ${m.localWords}w→${m.liveWords}w | ${m.title.slice(0, 60)}`,
      );
    }
  }

  const toFetch = [
    ...missingTitles.map((m) => ({ ...m, mode: "insert" as const })),
    ...thinLocal.map((m) => ({ ...m, mode: "update" as const })),
  ];

  let inserted = 0;
  let updated = 0;
  let catalogCreated = 0;
  let catalogLinked = 0;
  let failed = 0;
  const results: any[] = [];

  async function fetchLiveDraft(liveId: number) {
    const res = await fetch(`${LIVE}/api/content-studio/drafts/${liveId}`, {
      headers: { "x-admin-token": token },
    });
    if (!res.ok) throw new Error(`live draft ${liveId} HTTP ${res.status}`);
    return res.json();
  }

  for (const item of toFetch) {
    try {
      const live = await fetchLiveDraft(item.liveId);
      if (norm(live.title || "") !== norm(item.title)) {
        console.log(`SKIP live#${item.liveId} title changed during fetch`);
        results.push({ ...item, action: "skip_title_mismatch", liveTitle: live.title });
        continue;
      }
      const liveWords = wordsOf(live.content);
      if (liveWords < 5000) {
        console.log(`SKIP live#${item.liveId} thin content ${liveWords}w`);
        results.push({ ...item, action: "skip_thin", liveWords });
        continue;
      }

      const status =
        live.status === "published" || live.status === "ready" ? live.status : "ready";
      const stamp = {
        fingerprint: `live-backup:${item.liveId}:${liveWords}`,
        syncedAt: new Date().toISOString(),
        productionUrl: LIVE,
        liveDraftId: item.liveId,
        matchedBy: "exact_full_title",
      };
      const description =
        (stripProdSync(live.description || "") ? stripProdSync(live.description || "") + "\n\n" : "") +
        `---PROD_SYNC---\n${JSON.stringify(stamp)}\n---END_PROD_SYNC---`;

      const coverUrl = live.coverUrl || live.cover_url || null;
      const backgroundUrl = live.backgroundUrl || live.background_url || null;

      if (item.mode === "insert") {
        console.log(
          `${APPLY ? "INSERT" : "DRY"} new local draft ← live#${item.liveId} [${status}] ${liveWords}w | ${item.title.slice(0, 55)}`,
        );
        if (APPLY) {
          const ins = await client.query(
            `INSERT INTO draft_ebooks (
               title, genre, topic, description, outline, content,
               cover_url, background_url, pdf_url, suggested_price, status,
               cover_style_id, overlay_approved, published_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             RETURNING id`,
            [
              live.title,
              live.genre || "General",
              live.topic || live.title,
              description,
              live.outline || null,
              live.content,
              coverUrl,
              backgroundUrl,
              live.pdfUrl || live.pdf_url || null,
              live.suggestedPrice || live.suggested_price || null,
              status,
              live.coverStyleId || live.cover_style_id || null,
              live.overlayApproved ?? live.overlay_approved ?? false,
              status === "published" ? new Date() : null,
            ],
          );
          const newId = Number(ins.rows[0].id);
          localByTitle.set(norm(live.title), {
            id: newId,
            title: live.title,
            status,
            words: liveWords,
          });
          inserted++;
          results.push({ ...item, action: "inserted", localId: newId, liveWords });
        } else {
          inserted++;
          results.push({ ...item, action: "would_insert", liveWords });
        }
      } else {
        // update thin local
        console.log(
          `${APPLY ? "UPDATE" : "DRY"} local#${item.localId} ← live#${item.liveId} ${item.localWords}w→${liveWords}w | ${item.title.slice(0, 50)}`,
        );
        if (APPLY) {
          await client.query(
            `UPDATE draft_ebooks SET
               content=$1, outline=COALESCE($2, outline), description=$3,
               genre=COALESCE($4, genre), topic=COALESCE($5, topic),
               cover_url=COALESCE($6, cover_url), background_url=COALESCE($7, background_url),
               pdf_url=COALESCE($8, pdf_url), suggested_price=COALESCE($9, suggested_price),
               cover_style_id=COALESCE($10, cover_style_id), status=$11,
               published_at = CASE WHEN $11='published' THEN COALESCE(published_at, NOW()) ELSE published_at END
             WHERE id=$12 AND lower(trim(title))=lower(trim($13))`,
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
              item.localId,
              item.title,
            ],
          );
          updated++;
          results.push({ ...item, action: "updated", liveWords });
        } else {
          updated++;
          results.push({ ...item, action: "would_update", liveWords });
        }
      }
    } catch (e: any) {
      failed++;
      console.log(`FAIL live#${item.liveId}: ${e?.message || e}`);
      results.push({ ...item, action: "fail", error: String(e?.message || e) });
    }
  }

  // Catalog backup: every live visible book with exact title → local books row linked to local draft
  console.log("\n=== CATALOG BACKUP ===");
  for (const b of liveBooks) {
    const title = String(b.title || "").trim();
    if (!title) continue;
    const visible = b.visible !== false;
    if (!visible) continue;

    const localDraft = localByTitle.get(norm(title));
    // If draft still missing and we're dry-run, skip catalog create
    if (!localDraft) {
      // after apply inserts, map may have it; if still missing, note it
      if (APPLY) {
        results.push({ action: "catalog_skip_no_draft", title });
      }
      continue;
    }
    // Only link if local draft has content (or we just inserted)
    if (Number(localDraft.words || 0) < 100 && APPLY) {
      // refresh words
      const w = await client.query(
        `SELECT CASE WHEN content IS NULL OR trim(content)='' THEN 0
           ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words
         FROM draft_ebooks WHERE id=$1`,
        [localDraft.id],
      );
      localDraft.words = Number(w.rows[0]?.words || 0);
    }

    const existing = localBookByTitle.get(norm(title));
    if (existing) {
      if (Number(existing.source_draft_id) !== Number(localDraft.id)) {
        console.log(
          `${APPLY ? "RELINK" : "DRY"} catalog#${existing.id} → draft#${localDraft.id} | ${title.slice(0, 50)}`,
        );
        if (APPLY) {
          await client.query(`UPDATE books SET source_draft_id=$1, visible=true WHERE id=$2`, [
            localDraft.id,
            existing.id,
          ]);
          catalogLinked++;
        }
      }
      continue;
    }

    // Create catalog row for published-quality backups
    const cover =
      localDraft.cover_url ||
      localDraft.background_url ||
      b.coverUrl ||
      b.cover_url ||
      "/uploads/covers/placeholder.jpg";
    console.log(`${APPLY ? "CREATE" : "DRY"} catalog ← draft#${localDraft.id} | ${title.slice(0, 55)}`);
    if (APPLY) {
      // refresh cover from draft row
      const dr = await client.query(
        `SELECT cover_url, background_url, genre, description, suggested_price, status
         FROM draft_ebooks WHERE id=$1`,
        [localDraft.id],
      );
      const d = dr.rows[0];
      if (!d || d.status === "draft") {
        // still create if we have content and live had it visible
      }
      await client.query(
        `INSERT INTO books (title, author, genre, category, price, cover_url, description, visible, source_draft_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
        [
          title,
          b.author || "EbookGamez",
          d?.genre || b.genre || "General",
          b.category || d?.genre || "General",
          String(d?.suggested_price || b.price || "9.99"),
          d?.cover_url || d?.background_url || cover,
          d?.description || b.description || null,
          localDraft.id,
        ],
      );
      catalogCreated++;
      localBookByTitle.set(norm(title), { id: -1, title, source_draft_id: localDraft.id });
    } else {
      catalogCreated++;
    }
  }

  // Final verification counts
  const afterDrafts = await client.query(`
    SELECT count(*)::int AS n FROM draft_ebooks
  `);
  const afterTitles = await client.query(`SELECT title FROM draft_ebooks`);
  // Use same norm() as inventory (collapse whitespace) — SQL lower(trim) alone false-misses double spaces
  const localTitleSet = new Set(afterTitles.rows.map((r: any) => norm(r.title)));
  const liveMissingStill = liveSubstantial
    .filter((d) => Number(d.contentWordCount || 0) >= 5000)
    .filter((d) => !localTitleSet.has(norm(d.title)))
    .map((d) => ({ id: d.id, title: d.title, status: d.status, words: d.contentWordCount }));

  await client.end();

  const qualityResults: PackQualityResult[] = [];
  if (APPLY && RUN_QUALITY) {
    const touchedIds = [
      ...new Set(
        results
          .filter((r: any) => r.action === "inserted" || r.action === "updated")
          .map((r: any) => Number(r.localId))
          .filter((id: number) => Number.isFinite(id) && id > 0),
      ),
    ];
    console.log(`\n=== Pack quality (--quality) on ${touchedIds.length} touched draft(s) ===`);
    for (const localId of touchedIds) {
      const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, localId)).limit(1);
      if (!draft?.content || draft.content.length < 2000) continue;
      const q = await assessDraftPackQuality(draft);
      qualityResults.push(q);
      if (!q.pass) console.log(formatPackQualityReport(q) + "\n");
    }
    const fails = qualityResults.filter((q) => !q.pass);
    if (fails.length) {
      const holdPath = path.join(process.cwd(), "tmp", "backup-pull-QUALITY-HOLD.txt");
      fs.writeFileSync(
        holdPath,
        [
          "BACKUP PULL QUALITY HOLD — fix before KDP pack",
          "",
          ...fails.map((q) => formatPackQualityReport(q) + "\n"),
        ].join("\n"),
        "utf8",
      );
      console.log(`QUALITY HOLD: ${fails.length} book(s) → ${holdPath}`);
      process.exitCode = 2;
    } else {
      console.log("Pack quality: all touched substantial drafts PASS (or skipped thin).");
    }
  }

  const summary = {
    apply: APPLY,
    quality: RUN_QUALITY,
    inserted,
    updated,
    catalogCreated,
    catalogLinked,
    failed,
    qualityFailCount: qualityResults.filter((q) => !q.pass).length,
    localDraftRowsNow: afterDrafts.rows[0].n,
    liveSubstantialStillMissingExactTitle: liveMissingStill.length,
    liveMissingStill,
  };
  const outPath = path.join(
    process.cwd(),
    "tmp",
    APPLY ? "backup-pull-live-applied.json" : "backup-pull-live-dryrun.json",
  );
  fs.writeFileSync(
    outPath,
    JSON.stringify({ summary, qualityResults, results, missingTitles, thinLocal }, null, 2),
  );
  console.log("\n=== SUMMARY ===");
  console.log(summary);
  console.log(`Report: ${outPath}`);
  if (!APPLY) console.log("Re-run with --apply to write into Cursor DB.");
  if (APPLY && !RUN_QUALITY) {
    console.log("Tip: add --quality after --apply to auto-flag missing illustrations before KDP.");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
