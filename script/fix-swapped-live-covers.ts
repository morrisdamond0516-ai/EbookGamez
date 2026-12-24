/**
 * Fix live catalog books that share another title's cover.
 *   node script/run-tsx.mjs script/fix-swapped-live-covers.ts
 */
import "./load-env.ts";

const LIVE = (process.env.LIVE_SITE_URL || "https://ebookgamez.com").replace(/\/$/, "");
const ADMIN = process.env.ADMIN_PASSWORD;

/** Cross-title cover thefts found on live 2026-07-22 */
const FIXES: Array<{
  id: number;
  title: string;
  coverUrl: string;
  genre?: string;
}> = [
  {
    id: 712,
    title: "The Ember Bond",
    coverUrl: "/objstore/covers/ai-bg-artistic-painterly-1783570690920.png",
  },
  {
    id: 698,
    title: "Grade 1 Mathematics: Complete School Year",
    coverUrl: "/objstore/covers/ai-bg-experimental-239-1783763288410.png",
    genre: "Textbooks",
  },
];

async function main() {
  if (!ADMIN) throw new Error("ADMIN_PASSWORD required");

  const login = await fetch(`${LIVE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN }),
    signal: AbortSignal.timeout(20000),
  });
  if (!login.ok) throw new Error(`login failed ${login.status}`);
  const { token } = (await login.json()) as { token?: string };
  if (!token) throw new Error("no token");

  for (const fix of FIXES) {
    const before = await (await fetch(`${LIVE}/api/books/${fix.id}`)).json();
    console.log("BEFORE", {
      id: before.id,
      title: before.title,
      coverUrl: before.coverUrl,
      genre: before.genre,
    });

    if (before.title?.trim() !== fix.title) {
      console.error(`SKIP #${fix.id}: title mismatch "${before.title}" vs "${fix.title}"`);
      continue;
    }

    const probe = await fetch(`${LIVE}${fix.coverUrl}`, { signal: AbortSignal.timeout(20000) });
    if (!probe.ok) {
      console.error(`SKIP #${fix.id}: cover not reachable ${fix.coverUrl} (${probe.status})`);
      continue;
    }

    const body: Record<string, string> = { coverUrl: fix.coverUrl };
    if (fix.genre) body.genre = fix.genre;

    const resp = await fetch(`${LIVE}/api/books/${fix.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const text = await resp.text();
    console.log(`PUT #${fix.id} HTTP ${resp.status} ${text.slice(0, 100)}`);
  }

  console.log("\n=== VERIFY ===");
  for (const fix of FIXES) {
    const b = await (await fetch(`${LIVE}/api/books/${fix.id}`)).json();
    console.log({
      id: b.id,
      title: b.title,
      coverUrl: b.coverUrl,
      genre: b.genre,
      ok: b.coverUrl === fix.coverUrl,
    });
  }

  // Re-scan for remaining cross-title shared covers
  const all = await (await fetch(`${LIVE}/api/books?limit=1000`)).json();
  const books = Array.isArray(all) ? all : all.books || [];
  const byCover = new Map<string, { id: number; title: string }[]>();
  for (const b of books) {
    if (!b.coverUrl) continue;
    if (!byCover.has(b.coverUrl)) byCover.set(b.coverUrl, []);
    byCover.get(b.coverUrl)!.push({ id: b.id, title: b.title });
  }
  console.log("\n=== Remaining cross-title shared covers ===");
  for (const [url, list] of byCover) {
    if (list.length < 2) continue;
    const norms = new Set(list.map((x) => x.title.trim().toLowerCase()));
    if (norms.size === 1) continue; // same title duplicates
    console.log(url.split("/").pop());
    for (const x of list) console.log(" ", x.id, x.title.slice(0, 70));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
