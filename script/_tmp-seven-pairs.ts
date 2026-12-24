import "./load-env.ts";
import pg from "pg";
import { extractFirstH1 } from "../server/titleMismatchUtils.ts";

const PAIRS = [
  { shellId: 675, shell: "The Complete Home Electrical Wiring Guide", wrongH1: "Learning How to Learn: Science-Backed Strategies for Mastering Any Skill" },
  { shellId: 699, shell: "Mastering Micro-Meditations", wrongH1: "Mastering Micro" },
  { shellId: 670, shell: "Boundaries Without Guilt", wrongH1: "The Shadow Work Journal: 90 Days of Deep Self-Discovery and Emotional Healing" },
  { shellId: 671, shell: "The Home Barista Handbook", wrongH1: "Words That Built Empires: 500 Quotes on Leadership, Strategy, and Power" },
  { shellId: 672, shell: "Fermentation at Home", wrongH1: "How to Create Your Own Comic Book: From Concept to Published Issue" },
  { shellId: 669, shell: "The Communication Cure", wrongH1: "Introduction to Data Science with Python: From Statistics to Machine Learning" },
  { shellId: 674, shell: "The Vintage Home Revival", wrongH1: "The Ultimate Brain Games Collection: 500 Puzzles, Riddles, and Logic Challenges" },
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

const all = await client.query(`
  SELECT id, title, status, left(content, 600) AS head, length(content)::int AS len,
         cover_url IS NOT NULL AS has_cover
  FROM draft_ebooks
  WHERE content IS NOT NULL AND length(content) > 5000
  ORDER BY id
`);

console.log("For each of the 7: shell draft vs correct-titled copy elsewhere\n");

for (const p of PAIRS) {
  const shell = all.rows.find((r) => r.id === p.shellId);
  const wrongNorm = p.wrongH1.trim().toLowerCase();
  const correctDrafts = all.rows.filter((r) => {
    if (r.id === p.shellId) return false;
    const h1 = extractFirstH1(r.head || "")?.trim().toLowerCase() || "";
    const title = (r.title || "").trim().toLowerCase();
    return h1 === wrongNorm || title === wrongNorm;
  });

  console.log("=".repeat(70));
  console.log(`SHELL #${p.shellId}: ${p.shell}`);
  console.log(`  Wrong body H1: ${p.wrongH1.slice(0, 55)}…`);
  console.log(`  Shell has cover=${!!shell?.has_cover} dialogue=${shell?.len ?? 0} chars`);
  if (correctDrafts.length === 0) {
    console.log("  Correct-titled draft elsewhere: NONE");
  } else {
    for (const d of correctDrafts) {
      const h1 = extractFirstH1(d.head || "");
      console.log(`  Correct copy → #${d.id} "${d.title.slice(0, 50)}" status=${d.status} h1="${h1?.slice(0, 45)}" len=${d.len} cover=${d.has_cover}`);
    }
  }
}

await client.end();
