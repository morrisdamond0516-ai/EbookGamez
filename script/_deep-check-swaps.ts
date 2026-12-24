/**
 * Deep-check: missing-on-live titles + suspected Cursor content swaps.
 */
import "./load-env.ts";
import pg from "pg";
import { parseTitleRepairFromDescription, getPreviousTitlesFromDescription } from "../shared/titleRepairMetadata.ts";

const PROD = "https://ebookgamez.com";
const password = process.env.ADMIN_PASSWORD!;
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();

const focusIds = [649, 650, 669, 670, 671, 672, 707, 708, 709, 710];
const { rows } = await c.query(
  `SELECT id, title, description, content,
    CASE WHEN content IS NULL OR trim(content)='' THEN 0
      ELSE array_length(regexp_split_to_array(trim(content),'\\s+'),1) END AS words
   FROM draft_ebooks WHERE id = ANY($1::int[]) ORDER BY id`,
  [focusIds],
);

function firstCh(content: string) {
  const m = String(content || "").match(/##\s*Chapter\s+\d+[^\n]*/i);
  return m ? m[0].replace(/\s+/g, " ").slice(0, 90) : "(none)";
}

console.log("=== CURSOR focus books ===");
for (const d of rows) {
  const prev = getPreviousTitlesFromDescription(d.description);
  console.log(`#${d.id} w=${d.words} | ${d.title}`);
  if (prev.length) console.log(`  previousTitles: ${prev.join(" | ")}`);
  console.log(`  opens: ${firstCh(d.content)}`);
}

const login = await fetch(`${PROD}/api/admin/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ password }),
});
const { token } = await login.json();

async function exportTitles(titles: string[]) {
  const res = await fetch(`${PROD}/api/admin/export-drafts-for-pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-admin-token": token },
    body: JSON.stringify({ titles, limit: 20 }),
  });
  return (await res.json()).drafts || [];
}

// Search live by current + previous titles for "missing" books
console.log("\n=== MISSING? Search live by current + previous titles ===");
for (const id of [649, 650, 707, 708, 709, 710]) {
  const d = rows.find((r) => r.id === id)!;
  const titles = [d.title, ...getPreviousTitlesFromDescription(d.description)];
  const found = await exportTitles(titles);
  if (!found.length) {
    console.log(`#${id} NOT on live under any known title: ${titles.join(" / ")}`);
    continue;
  }
  for (const f of found) {
    console.log(
      `#${id} FOUND live#${f.liveDraftId ?? f.id} as "${f.title}" (search used ${titles.length} title variants)`,
    );
    console.log(`  live opens: ${firstCh(f.content)}`);
  }
}

// For swap suspects: find which Cursor book owns the "correct" chapter text that live has
console.log("\n=== SWAP suspects: who on Cursor owns the LIVE chapter openings? ===");
const liveOpenings = [
  { title: "Boundaries Without Guilt: Protecting Your Peace in Every Relationship", ch: "The Boundary Map" },
  { title: "The Communication Cure: Conflict Resolution Skills for Couples Who Actually Love Each Other", ch: "Myth of" },
  { title: "The Home Barista Handbook: Espresso, Latte Art, and Coffee Science", ch: "Barista Mindset" },
  { title: "Fermentation at Home: Kombucha, Kimchi, Sourdough, and Beyond", ch: "Glowing Jar" },
];

const liveCopies = await exportTitles(liveOpenings.map((x) => x.title));
for (const expect of liveOpenings) {
  const live = liveCopies.find((d: any) => d.title === expect.title);
  const liveCh = firstCh(live?.content);
  console.log(`\nLIVE "${expect.title.slice(0, 40)}..." → ${liveCh}`);
  // Find cursor row whose content contains this chapter fragment
  const { rows: hits } = await c.query(
    `SELECT id, title FROM draft_ebooks
     WHERE content ILIKE $1
     ORDER BY id LIMIT 5`,
    [`%${expect.ch}%`],
  );
  console.log(`  Cursor rows containing "${expect.ch}":`);
  for (const h of hits) console.log(`    #${h.id} ${h.title}`);
}

// What does Cursor #669-672 content belong to? Search by their wrong chapter fragments
console.log("\n=== What titles SHOULD Cursor 669-672 content belong to? ===");
const wrongFrags = [
  { id: 669, frag: "Data Science System" },
  { id: 670, frag: "Meeting Your Shadow" },
  { id: 671, frag: "Inner Empire" },
  { id: 672, frag: "One-Issue North Star" },
];
for (const w of wrongFrags) {
  const d = rows.find((r) => r.id === w.id)!;
  console.log(`\nCursor #${w.id} titled "${d.title.slice(0, 40)}" opens with ${w.frag}`);
  // Find other books that mention this in title genre expectations
  const { rows: titleHits } = await c.query(
    `SELECT id, title FROM draft_ebooks
     WHERE title ILIKE $1 OR topic ILIKE $1
     ORDER BY id LIMIT 8`,
    [`%${w.frag.split(" ").slice(0, 2).join(" ")}%`],
  );
  // Better: find which published title's expected topic matches fragment
  if (w.frag.includes("Data Science")) {
    const { rows: t } = await c.query(`SELECT id, title FROM draft_ebooks WHERE title ILIKE '%data science%' ORDER BY id`);
    console.log(`  Candidate rightful titles: ${t.map((x) => `#${x.id} ${x.title}`).join(" ; ")}`);
  }
  if (w.frag.includes("Shadow")) {
    const { rows: t } = await c.query(`SELECT id, title FROM draft_ebooks WHERE title ILIKE '%shadow%' ORDER BY id`);
    console.log(`  Candidate rightful titles: ${t.map((x) => `#${x.id} ${x.title}`).join(" ; ")}`);
  }
  if (w.frag.includes("Inner Empire") || w.frag.includes("Self-Command")) {
    const { rows: t } = await c.query(`SELECT id, title FROM draft_ebooks WHERE title ILIKE '%empire%' OR title ILIKE '%self-command%' OR title ILIKE '%philosophy%' ORDER BY id LIMIT 10`);
    console.log(`  Candidate rightful titles: ${t.map((x) => `#${x.id} ${x.title}`).join(" ; ")}`);
  }
  if (w.frag.includes("North Star") || w.frag.includes("Comic")) {
    const { rows: t } = await c.query(`SELECT id, title FROM draft_ebooks WHERE title ILIKE '%comic%' ORDER BY id`);
    console.log(`  Candidate rightful titles: ${t.map((x) => `#${x.id} ${x.title}`).join(" ; ")}`);
  }
  console.log(`  opens: ${firstCh(d.content)}`);
}

await c.end();
