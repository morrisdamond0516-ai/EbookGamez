/**
 * Audit + fix live schoolbook catalog rows that got wrong genres/covers
 * from push-to-production matching the wrong storefront book.
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { ilike, or, and, eq } from "drizzle-orm";

const LIVE = (process.env.LIVE_SITE_URL || "https://ebookgamez.com").replace(/\/$/, "");
const ADMIN = process.env.ADMIN_PASSWORD!;

const SCHOOL_PATTERNS = [
  "Kindergarten",
  "Grade 1",
  "Grade 2",
  "Grade 3",
  "Grade 4",
  "Grade 5",
  "Complete School Year",
];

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

async function main() {
  if (!ADMIN) throw new Error("ADMIN_PASSWORD required");

  const liveBooks = await (await fetch(`${LIVE}/api/books?limit=1000`)).json();
  const books: any[] = Array.isArray(liveBooks) ? liveBooks : liveBooks.books || [];

  const schoolish = books.filter((b) => {
    const t = (b.title || "") as string;
    return SCHOOL_PATTERNS.some((p) => t.includes(p));
  });

  console.log(`Found ${schoolish.length} school-titled books on live\n`);

  const badGenre = schoolish.filter((b) => {
    const g = (b.genre || "").toLowerCase();
    return !g.includes("textbook") && !g.includes("education") && !g.includes("learning");
  });

  console.log("=== Wrong genre (should be Textbooks) ===");
  for (const b of badGenre) {
    console.log(`#${b.id} genre="${b.genre}" | ${b.title}`);
  }

  // Match local drafts by exact/near title for correct cover+genre
  const localDrafts = await db
    .select({
      id: draftEbooks.id,
      title: draftEbooks.title,
      coverUrl: draftEbooks.coverUrl,
      genre: draftEbooks.genre,
      status: draftEbooks.status,
    })
    .from(draftEbooks)
    .where(
      or(
        ...SCHOOL_PATTERNS.map((p) => ilike(draftEbooks.title, `%${p}%`)),
      ),
    );

  const byTitle = new Map(
    localDrafts.map((d) => [d.title!.trim().toLowerCase(), d]),
  );

  const token = await login();
  const fixes: { id: number; title: string; coverUrl?: string; genre: string }[] = [];

  for (const b of schoolish) {
    const local = byTitle.get(b.title.trim().toLowerCase());
    const wantGenre = "Textbooks";
    let wantCover = b.coverUrl as string;

    if (local?.coverUrl) {
      const file = local.coverUrl.split("/").pop()!;
      wantCover = `/objstore/covers/${file}`;
      // verify exists
      const probe = await fetch(`${LIVE}${wantCover}`, {
        method: "HEAD",
        signal: AbortSignal.timeout(15000),
      });
      if (!probe.ok) {
        const alt = `/uploads/covers/${file}`;
        const p2 = await fetch(`${LIVE}${alt}`, {
          method: "HEAD",
          signal: AbortSignal.timeout(15000),
        });
        wantCover = p2.ok ? `/objstore/covers/${file}` : b.coverUrl;
        if (!p2.ok) console.warn(`cover missing for ${b.title}: ${file}`);
      }
    }

    const genreWrong = (b.genre || "") !== wantGenre;
    const coverWrong = local?.coverUrl && !String(b.coverUrl).endsWith(local.coverUrl.split("/").pop()!);

    if (genreWrong || coverWrong) {
      fixes.push({
        id: b.id,
        title: b.title,
        genre: wantGenre,
        coverUrl: coverWrong ? wantCover : undefined,
      });
      console.log(
        `FIX #${b.id}: genre ${b.genre}→${wantGenre}` +
          (coverWrong ? ` cover→${wantCover?.split("/").pop()}` : " (cover ok)"),
      );
    }
  }

  // Also check Ember Bond genre
  const ember = books.find((b) => b.title === "The Ember Bond");
  if (ember && ember.genre !== "Fantasy") {
    fixes.push({ id: ember.id, title: ember.title, genre: "Fantasy" });
    console.log(`FIX #${ember.id} Ember Bond genre ${ember.genre}→Fantasy`);
  }

  console.log(`\nApplying ${fixes.length} fixes...`);
  for (const fix of fixes) {
    const body: Record<string, string> = { genre: fix.genre };
    if (fix.coverUrl) body.coverUrl = fix.coverUrl;
    const resp = await fetch(`${LIVE}/api/books/${fix.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) {
      console.error(`FAIL #${fix.id}`, await resp.text());
    } else {
      console.log(`OK #${fix.id} ${fix.title.slice(0, 50)}`);
    }
  }

  // Verify schoolbooks
  console.log("\n=== VERIFY schoolbooks still wrong genre? ===");
  const after = await (await fetch(`${LIVE}/api/books?limit=1000`)).json();
  const afterBooks: any[] = Array.isArray(after) ? after : after.books || [];
  const stillBad = afterBooks.filter((b) => {
    const t = b.title || "";
    if (!SCHOOL_PATTERNS.some((p) => t.includes(p))) return false;
    const g = (b.genre || "").toLowerCase();
    return !g.includes("textbook") && !g.includes("education");
  });
  console.log(stillBad.length ? stillBad.map((b) => `#${b.id} ${b.genre} ${b.title}`) : "none");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
