import "./load-env.ts";

const LIVE = "https://ebookgamez.com";
const ADMIN = process.env.ADMIN_PASSWORD!;

const FIXES = [
  {
    id: 711,
    title: "The Neighbor's Lie",
    genre: "Mystery / Thriller",
    coverUrl: "/objstore/covers/ai-bg-dalle3-vivid-1783572562482.png",
  },
  {
    id: 713,
    title: "The Last Upload",
    genre: "Science Fiction",
    coverUrl: "/objstore/covers/ai-bg-dalle3-vivid-1783572607346.png",
  },
];

async function main() {
  const login = await fetch(`${LIVE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: ADMIN }),
  });
  const { token } = (await login.json()) as { token: string };

  for (const fix of FIXES) {
    const before = await (await fetch(`${LIVE}/api/books/${fix.id}`)).json();
    if (before.title !== fix.title) {
      console.error("title mismatch", before.title, fix.title);
      continue;
    }
    const probe = await fetch(`${LIVE}${fix.coverUrl}`);
    if (!probe.ok) {
      console.error("cover missing", fix.coverUrl, probe.status);
      // try upload path existence via uploads
      const alt = fix.coverUrl.replace("/objstore/", "/uploads/");
      const p2 = await fetch(`${LIVE}${alt}`);
      console.log("uploads alt", p2.status, alt);
      if (!p2.ok) continue;
    }
    const resp = await fetch(`${LIVE}/api/books/${fix.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
      },
      body: JSON.stringify({ genre: fix.genre, coverUrl: fix.coverUrl }),
    });
    const j = await resp.json();
    console.log("OK", j.id, j.genre, j.coverUrl?.split("/").pop());
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
