/**
 * After pulling live manuscripts into local placers:
 * 1) Point existing local catalog rows at the LOCAL draft ids (not live ids)
 * 2) Create missing local catalog rows for published drafts (exact title)
 * 3) Leave "ready" drafts without forcing storefront publish
 *
 *   node script/run-tsx.mjs script/fix-pulled-placer-wiring.ts
 *   node script/run-tsx.mjs script/fix-pulled-placer-wiring.ts --apply
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import pg from "pg";

const APPLY = process.argv.includes("--apply");
const LIVE = (process.env.SYNC_BASE_URL || process.env.REPLIT_URL || "https://ebookgamez.com").replace(
  /\/$/,
  "",
);

function norm(t: string): string {
  return String(t || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

async function main() {
  const audit = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "tmp", "pulled-wiring-audit.json"), "utf8"),
  );
  const applied = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "tmp", "pull-live-placers-applied.json"), "utf8"),
  );
  const pairs = (applied.results || []).filter((r: any) => r.action === "pulled");

  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();

  let liveBooks: any[] = [];
  try {
    const res = await fetch(`${LIVE}/api/books?limit=2000`);
    if (res.ok) {
      const j = await res.json();
      liveBooks = j.books || j || [];
    }
  } catch {}
  const liveByExact = new Map<string, any>();
  for (const b of liveBooks) liveByExact.set(norm(b.title || ""), b);

  console.log({ apply: APPLY, catalogFixes: audit.catalogFixes?.length, pairs: pairs.length });

  // 1) Fix existing catalog sourceDraftId
  let catalogRelinked = 0;
  for (const f of audit.catalogFixes || []) {
    console.log(
      `${APPLY ? "RELINK" : "DRY"} book#${f.bookId} source ${f.from} → local draft #${f.to}`,
    );
    if (APPLY) {
      await c.query(`UPDATE books SET source_draft_id = $1, visible = true WHERE id = $2`, [
        f.to,
        f.bookId,
      ]);
      catalogRelinked++;
    }
  }

  // 2) Create missing catalog rows for published drafts only
  let catalogCreated = 0;
  let skippedReady = 0;
  for (const p of pairs) {
    const dRes = await c.query(
      `SELECT id, title, status, genre, description, cover_url, background_url, suggested_price,
         CASE WHEN content IS NULL OR trim(content)='' THEN 0
           ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words
       FROM draft_ebooks WHERE id = $1`,
      [p.localId],
    );
    const d = dRes.rows[0];
    if (!d || Number(d.words) < 5000) continue;

    const existing = await c.query(
      `SELECT id, source_draft_id FROM books WHERE lower(trim(title)) = lower(trim($1))`,
      [d.title],
    );
    if (existing.rows.length) {
      // ensure source points at this local draft if empty/wrong
      for (const b of existing.rows) {
        if (Number(b.source_draft_id) !== Number(d.id)) {
          const src = await c.query(
            `SELECT id, title,
               CASE WHEN content IS NULL OR trim(content)='' THEN 0
                 ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words
             FROM draft_ebooks WHERE id = $1`,
            [b.source_draft_id],
          );
          const sd = src.rows[0];
          const ok =
            sd &&
            norm(sd.title) === norm(d.title) &&
            Number(sd.words) >= 5000;
          if (!ok) {
            console.log(
              `${APPLY ? "RELINK" : "DRY"} existing book#${b.id} → draft #${d.id} (${d.title.slice(0, 40)})`,
            );
            if (APPLY) {
              await c.query(`UPDATE books SET source_draft_id = $1 WHERE id = $2`, [d.id, b.id]);
              catalogRelinked++;
            }
          }
        }
      }
      continue;
    }

    if (d.status !== "published") {
      skippedReady++;
      console.log(`SKIP catalog create (status=${d.status}) draft#${d.id} ${d.title.slice(0, 50)}`);
      continue;
    }

    const live = liveByExact.get(norm(d.title));
    const cover =
      d.cover_url ||
      d.background_url ||
      live?.coverUrl ||
      live?.cover_url ||
      "/uploads/covers/placeholder.jpg";
    const price = String(d.suggested_price || live?.price || "9.99");
    const author = live?.author || "EbookGamez";
    const category = live?.category || d.genre || "General";
    const visible = live?.visible !== false;
    const description = d.description || live?.description || null;

    console.log(
      `${APPLY ? "CREATE" : "DRY"} catalog for draft#${d.id} "${d.title.slice(0, 50)}" visible=${visible}`,
    );
    if (APPLY) {
      await c.query(
        `INSERT INTO books (title, author, genre, category, price, cover_url, description, visible, source_draft_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          d.title,
          author,
          d.genre || "General",
          category,
          price,
          cover,
          description,
          visible,
          d.id,
        ],
      );
      catalogCreated++;
    }
  }

  await c.end();
  console.log("\n=== DONE ===", {
    apply: APPLY,
    catalogRelinked,
    catalogCreated,
    skippedReadyNoStorefrontForce: skippedReady,
  });
  if (!APPLY) console.log("Re-run with --apply to write changes.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
