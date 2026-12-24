/**
 * Point live catalog covers at /objstore/covers/... so storefront optimizedSrc (?w=)
 * works. /uploads/covers + /img/400/... 404s when the file is only in GCS.
 *
 * Usage: npx tsx script/fix-live-cover-urls.ts
 */
import "./load-env.ts";

const LIVE = (process.env.LIVE_SITE_URL || "https://ebookgamez.com").replace(/\/$/, "");
const ADMIN = process.env.ADMIN_PASSWORD;

const BOOKS = [
  { id: 714, title: "Luna and the Starwhale", file: "ai-bg-artistic-painterly-1783573412677.png" },
  { id: 715, title: "Captain Whiskers and the Pirate Moon", file: "ai-bg-artistic-painterly-1783573464627.png" },
  {
    id: 646,
    title: "The Secret Library Under the Stairs: A Chapter Book for Young Readers",
    file: "ai-overlay-696-1774972469872.png",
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
  if (!login.ok) throw new Error(`login failed HTTP ${login.status}`);
  const { token } = (await login.json()) as { token?: string };
  if (!token) throw new Error("no token");

  for (const book of BOOKS) {
    const coverUrl = `/objstore/covers/${book.file}`;
    const probe = await fetch(`${LIVE}${coverUrl}`, { signal: AbortSignal.timeout(20000) });
    if (!probe.ok) {
      console.error(`SKIP #${book.id}: ${coverUrl} not reachable (${probe.status})`);
      continue;
    }
    const resp = await fetch(`${LIVE}/api/books/${book.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify({ coverUrl }),
      signal: AbortSignal.timeout(30000),
    });
    const text = await resp.text();
    console.log(`#${book.id} ${book.title} → ${coverUrl} HTTP ${resp.status} ${text.slice(0, 120)}`);
  }

  for (const book of BOOKS) {
    const r = await fetch(`${LIVE}/api/books/${book.id}`, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    console.log("verify", { id: j.id, title: j.title, coverUrl: j.coverUrl });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
