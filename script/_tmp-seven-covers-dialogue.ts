import "./load-env.ts";
import pg from "pg";
import { extractFirstH1 } from "../server/titleMismatchUtils.ts";

const SEVEN = [
  { id: 675, title: "The Complete Home Electrical Wiring Guide: Safe DIY from Outlets to Panels" },
  { id: 699, title: "Mastering Micro-Meditations: Using 2-Minute Practices to Reduce Stress and Increase Focus in a Busy World" },
  { id: 670, title: "Boundaries Without Guilt: Protecting Your Peace in Every Relationship" },
  { id: 671, title: "The Home Barista Handbook: Espresso, Latte Art, and Coffee Science" },
  { id: 672, title: "Fermentation at Home: Kombucha, Kimchi, Sourdough, and Beyond" },
  { id: 669, title: "The Communication Cure: Conflict Resolution Skills for Couples Who Actually Love Each Other" },
  { id: 674, title: "The Vintage Home Revival: Thrifting, Upcycling, and Styling Secondhand Finds" },
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

console.log("SEVEN SHELL DRAFTS — title / cover / outline / dialogue\n");

for (const s of SEVEN) {
  const r = await client.query(
    `SELECT d.id, d.title, d.status, d.cover_url, d.background_url, d.cover_style_id,
            length(coalesce(d.content,''))::int AS content_len,
            length(coalesce(d.outline,''))::int AS outline_len,
            left(d.content, 300) AS head,
            left(d.outline, 200) AS outline_head,
            b.id AS book_id, b.title AS book_title, b.cover_url AS book_cover
     FROM draft_ebooks d
     LEFT JOIN books b ON lower(trim(b.title)) = lower(trim(d.title))
     WHERE d.id = $1`,
    [s.id],
  );
  const row = r.rows[0];
  const h1 = row ? extractFirstH1(row.head || "") : null;
  const hasCover = !!(row?.cover_url || row?.background_url);
  const hasOutline = (row?.outline_len || 0) > 200;
  const hasDialogue = (row?.content_len || 0) > 5000;
  const dialogueMatchesTitle = h1 && h1.toLowerCase().includes(row.title.split(":")[0].slice(0, 20).toLowerCase().slice(0, 15));

  console.log("=".repeat(70));
  console.log(`#${s.id} ${s.title.slice(0, 62)}`);
  console.log({
    hasCover: hasCover,
    coverUrl: row?.cover_url ? "yes" : "no",
    coverStyleId: row?.cover_style_id || "(none)",
    hasOutline: hasOutline,
    outlineAbout: row?.outline_head?.replace(/\s+/g, " ").slice(0, 100),
    hasDialogue: hasDialogue,
    contentLen: row?.content_len,
    contentH1: h1,
    dialogueForThisTitle: false, // set below
    catalogBookId: row?.book_id,
    catalogHasCover: !!row?.book_cover,
  });

  // Any draft anywhere whose H1 equals the shell title?
  const h1Match = await client.query(
    `SELECT id, title, length(content)::int AS len
     FROM draft_ebooks
     WHERE content IS NOT NULL AND length(content) > 500
     ORDER BY id`,
  );
  const shellNorm = s.title.trim().toLowerCase();
  const foundH1 = (h1Match.rows as { id: number; title: string; len: number; head?: string }[]).filter((d) => {
    // need full content for h1 - requery only matches
    return false;
  });
}

// Second pass: any manuscript whose H1 is exactly the shell title
console.log("\n" + "=".repeat(70));
console.log("ANY manuscript whose content H1 equals the SHELL title?\n");

const all = await client.query(`
  SELECT id, title, left(content, 400) AS head, length(content)::int AS len,
         cover_url IS NOT NULL AS has_cover
  FROM draft_ebooks
  WHERE content IS NOT NULL AND length(content) > 500
`);

for (const s of SEVEN) {
  const shellNorm = s.title.trim().toLowerCase();
  const matches = all.rows.filter((row: { head: string; title: string; id: number; len: number; has_cover: boolean }) => {
    const h1 = extractFirstH1(row.head || "");
    return h1 && h1.trim().toLowerCase() === shellNorm;
  });
  console.log(`${s.title.slice(0, 55)}…`);
  if (matches.length === 0) {
    console.log("  → NO dialogue manuscript found with this title as H1\n");
  } else {
    for (const m of matches) {
      console.log(`  → Draft #${m.id} "${m.title.slice(0, 50)}" ${m.len} chars cover=${m.has_cover}\n`);
    }
  }
}

await client.end();
