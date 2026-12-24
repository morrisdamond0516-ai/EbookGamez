/**
 * Full live vs local audit: find catalog rows whose genre/cover don't match
 * the published local draft of the same title — then fix them.
 *
 *   node script/run-tsx.mjs script/audit-and-fix-live-catalog-metadata.ts
 *   node script/run-tsx.mjs script/audit-and-fix-live-catalog-metadata.ts --apply
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq, and, isNotNull } from "drizzle-orm";

const LIVE = (process.env.LIVE_SITE_URL || "https://ebookgamez.com").replace(/\/$/, "");
const ADMIN = process.env.ADMIN_PASSWORD;
const APPLY = process.argv.includes("--apply");

function normTitle(t: string): string {
  return t.trim().toLowerCase().replace(/\s+/g, " ");
}

function coverFile(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/(?:uploads|objstore)\/covers\/(.+)$/);
  return m ? m[1] : url.split("/").pop() || null;
}

function genreFamily(g: string): string {
  const x = (g || "").toLowerCase();
  if (x.includes("textbook") || x.includes("education") || x.includes("learning")) return "edu";
  return x;
}

async function login(): Promise<string> {
  const r = await fetch(`${LIVE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`login ${r.status}`);
  const j = (await r.json()) as { token?: string };
  if (!j.token) throw new Error("no token");
  return j.token;
}

async function coverExistsOnLive(file: string): Promise<boolean> {
  for (const base of ["/objstore/covers/", "/uploads/covers/"]) {
    try {
      const r = await fetch(`${LIVE}${base}${file}`, {
        method: "HEAD",
        signal: AbortSignal.timeout(12000),
      });
      if (r.ok) return true;
    } catch {
      /* continue */
    }
  }
  return false;
}

async function main() {
  if (!ADMIN) throw new Error("ADMIN_PASSWORD required");

  console.log("Loading local published drafts…");
  const drafts = await db
    .select({
      id: draftEbooks.id,
      title: draftEbooks.title,
      genre: draftEbooks.genre,
      coverUrl: draftEbooks.coverUrl,
      backgroundUrl: draftEbooks.backgroundUrl,
      status: draftEbooks.status,
    })
    .from(draftEbooks)
    .where(and(eq(draftEbooks.status, "published"), isNotNull(draftEbooks.title)));

  // Prefer the draft with a cover when multiple share a title
  const draftByTitle = new Map<
    string,
    { id: number; title: string; genre: string | null; coverFile: string | null }
  >();
  for (const d of drafts) {
    if (!d.title) continue;
    const key = normTitle(d.title);
    const file = coverFile(d.coverUrl) || coverFile(d.backgroundUrl);
    const existing = draftByTitle.get(key);
    if (!existing || (!existing.coverFile && file)) {
      draftByTitle.set(key, {
        id: d.id,
        title: d.title,
        genre: d.genre,
        coverFile: file,
      });
    }
  }
  console.log(`Local published drafts with titles: ${draftByTitle.size}`);

  console.log("Loading live catalog…");
  const liveRaw = await (await fetch(`${LIVE}/api/books?limit=1000`, {
    signal: AbortSignal.timeout(60000),
  })).json();
  const liveBooks: any[] = Array.isArray(liveRaw) ? liveRaw : liveRaw.books || [];
  console.log(`Live books: ${liveBooks.length}`);

  type Mismatch = {
    liveId: number;
    title: string;
    localDraftId: number;
    liveGenre: string;
    localGenre: string;
    liveCover: string | null;
    localCover: string | null;
    genreMismatch: boolean;
    coverMismatch: boolean;
  };

  const mismatches: Mismatch[] = [];

  for (const b of liveBooks) {
    const key = normTitle(b.title || "");
    const local = draftByTitle.get(key);
    if (!local) continue; // no local twin — skip (not inventing)

    const liveCover = coverFile(b.coverUrl);
    const genreMismatch =
      !!local.genre &&
      !!b.genre &&
      genreFamily(local.genre) !== genreFamily(b.genre) &&
      local.genre.trim().toLowerCase() !== String(b.genre).trim().toLowerCase();

    const coverMismatch =
      !!local.coverFile && !!liveCover && local.coverFile !== liveCover;

    if (genreMismatch || coverMismatch) {
      mismatches.push({
        liveId: b.id,
        title: b.title,
        localDraftId: local.id,
        liveGenre: b.genre || "",
        localGenre: local.genre || "",
        liveCover,
        localCover: local.coverFile,
        genreMismatch,
        coverMismatch,
      });
    }
  }

  console.log(`\nFound ${mismatches.length} live books that disagree with local published drafts:\n`);
  for (const m of mismatches) {
    const bits: string[] = [];
    if (m.genreMismatch) bits.push(`genre: "${m.liveGenre}" → "${m.localGenre}"`);
    if (m.coverMismatch) bits.push(`cover: ${m.liveCover} → ${m.localCover}`);
    console.log(`#${m.liveId} (local draft #${m.localDraftId}) ${m.title.slice(0, 60)}`);
    console.log(`  ${bits.join("; ")}`);
  }

  if (!APPLY) {
    console.log(`\nDry run only. Re-run with --apply to push fixes to live.`);
    return;
  }

  const token = await login();
  let fixed = 0;
  let skipped = 0;

  for (const m of mismatches) {
    const body: Record<string, string> = {};
    if (m.genreMismatch && m.localGenre) body.genre = m.localGenre;
    if (m.coverMismatch && m.localCover) {
      const ok = await coverExistsOnLive(m.localCover);
      if (!ok) {
        console.warn(`SKIP cover #${m.liveId}: ${m.localCover} not on live yet`);
      } else {
        body.coverUrl = `/objstore/covers/${m.localCover}`;
      }
    }
    if (Object.keys(body).length === 0) {
      skipped++;
      continue;
    }

    const before = await (await fetch(`${LIVE}/api/books/${m.liveId}`)).json();
    if (normTitle(before.title || "") !== normTitle(m.title)) {
      console.warn(`SKIP #${m.liveId}: title changed`);
      skipped++;
      continue;
    }

    const resp = await fetch(`${LIVE}/api/books/${m.liveId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) {
      console.error(`FAIL #${m.liveId}`, (await resp.text()).slice(0, 120));
      skipped++;
    } else {
      fixed++;
      console.log(`FIXED #${m.liveId} ${m.title.slice(0, 50)}`, body);
    }
  }

  console.log(`\nDone. fixed=${fixed} skipped=${skipped}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
