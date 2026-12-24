/**
 * Audit Cursor local DB: are draft IDs holding the right books?
 * Checks title↔content fit, duplicate titles, and cross-ID content swaps.
 */
import "./load-env.ts";
import pg from "pg";
import crypto from "crypto";

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();

const { rows } = await c.query(`
  SELECT id, status, title, genre,
    CASE WHEN content IS NULL OR trim(content) = '' THEN 0
      ELSE array_length(regexp_split_to_array(trim(content), '\\s+'), 1) END AS words,
    left(coalesce(content, ''), 2500) AS head,
    md5(coalesce(content, '')) AS content_md5,
    (cover_url IS NOT NULL OR background_url IS NOT NULL) AS has_cover
  FROM draft_ebooks
  WHERE id >= 700
  ORDER BY id
`);

function tokensFromTitle(title: string): string[] {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !["complete", "school", "year", "grade", "with", "from", "that", "this", "your"].includes(w));
}

function scoreTitleInHead(title: string, head: string): number {
  const toks = tokensFromTitle(title);
  if (!toks.length) return 1;
  const h = head.toLowerCase();
  let hit = 0;
  for (const t of toks) if (h.includes(t)) hit++;
  return hit / toks.length;
}

// Extract first chapter heading from content head
function firstChapter(head: string): string {
  const m = head.match(/##\s*Chapter\s+\d+[^\n]*/i);
  return m ? m[0].replace(/\s+/g, " ").slice(0, 80) : "(no chapter heading in first 2500 chars)";
}

console.log("=== CURSOR DB INTEGRITY id>=700 ===\n");

// 1) Duplicate titles
const byTitle = new Map<string, number[]>();
for (const r of rows) {
  const k = String(r.title || "").trim().toLowerCase();
  if (!k) continue;
  if (!byTitle.has(k)) byTitle.set(k, []);
  byTitle.get(k)!.push(r.id);
}
const dupes = [...byTitle.entries()].filter(([, ids]) => ids.length > 1);
console.log(`Duplicate titles: ${dupes.length}`);
for (const [t, ids] of dupes.slice(0, 20)) {
  console.log(`  "${t.slice(0, 50)}" → ids ${ids.join(", ")}`);
}

// 2) Duplicate content hashes (same body under different IDs)
const byHash = new Map<string, number[]>();
for (const r of rows) {
  if (!r.content_md5 || Number(r.words) < 500) continue;
  if (!byHash.has(r.content_md5)) byHash.set(r.content_md5, []);
  byHash.get(r.content_md5)!.push(r.id);
}
const hashDupes = [...byHash.entries()].filter(([, ids]) => ids.length > 1);
console.log(`\nIdentical content shared by multiple IDs: ${hashDupes.length}`);
for (const [h, ids] of hashDupes.slice(0, 15)) {
  const titles = ids.map((id) => {
    const row = rows.find((x) => x.id === id)!;
    return `#${id}(${row.title?.slice(0, 30)})`;
  });
  console.log(`  ${titles.join(" | ")}`);
}

// 3) Title↔content fit for published / substantial
console.log("\n=== Title↔content fit (published or words>=5k) ===");
const suspects: Array<{ id: number; title: string; score: number; ch: string; words: number }> = [];
for (const r of rows) {
  if (r.status !== "published" && Number(r.words) < 5000) continue;
  if (Number(r.words) < 500) continue;
  const score = scoreTitleInHead(r.title, r.head);
  const ch = firstChapter(r.head);
  if (score < 0.35) {
    suspects.push({ id: r.id, title: r.title, score, ch, words: Number(r.words) });
  }
}
console.log(`Low title↔opening fit: ${suspects.length}`);
for (const s of suspects.slice(0, 40)) {
  console.log(`  #${s.id} score=${s.score.toFixed(2)} w=${s.words} | ${s.title.slice(0, 45)}`);
  console.log(`     opens: ${s.ch}`);
}

// 4) Schoolbook series order check 729-747
console.log("\n=== Schoolbook series 729–747 (expected order) ===");
const expected: Array<[number, string]> = [
  [729, "Kindergarten Reading"],
  [730, "Kindergarten Mathematics"],
  [731, "Kindergarten Science"],
  [732, "Kindergarten Social"],
  [733, "Grade 1 Reading"],
  [734, "Grade 1 Mathematics"],
  [735, "Grade 1 Science"],
  [736, "Grade 1 Social"],
  [737, "Grade 2 Reading"],
  [738, "Grade 2 Mathematics"],
  [739, "Grade 2 Science"],
  [740, "Grade 2 Social"],
  [741, "Grade 3 Reading"],
  [742, "Grade 3 Mathematics"],
  [743, "Grade 3 Science"],
  [744, "Grade 3 Social"],
  [745, "Grade 4 Reading"],
  [746, "Grade 4 Mathematics"],
  [747, "Grade 4 Science"],
];
for (const [id, expect] of expected) {
  const r = rows.find((x) => x.id === id);
  if (!r) {
    console.log(`  #${id} MISSING — expected ${expect}`);
    continue;
  }
  const ok = String(r.title).includes(expect.split(" ")[0]) && String(r.title).toLowerCase().includes(expect.split(" ").slice(-1)[0].toLowerCase().slice(0, 4));
  // simpler: title contains expected fragment
  const fragOk = String(r.title).toLowerCase().includes(expect.toLowerCase().replace(" social", " social"));
  const score = scoreTitleInHead(r.title, r.head);
  console.log(
    `  #${id} [${r.status}] w=${r.words} fit=${score.toFixed(2)} ${fragOk || String(r.title).includes(expect) ? "TITLE_OK" : "TITLE_WRONG?"} | ${String(r.title).slice(0, 55)}`,
  );
  console.log(`       ${firstChapter(r.head)}`);
}

// 5) Cross-check: does any school's content mention a different grade subject strongly?
console.log("\n=== Cross-contamination sniff (grade/subject in wrong book) ===");
const subjectHints: Array<[RegExp, string]> = [
  [/kindergarten/i, "Kindergarten"],
  [/grade\s*1\b/i, "Grade 1"],
  [/grade\s*2\b/i, "Grade 2"],
  [/grade\s*3\b/i, "Grade 3"],
  [/grade\s*4\b/i, "Grade 4"],
];
for (const id of [729, 734, 742, 745, 747]) {
  const r = rows.find((x) => x.id === id);
  if (!r) continue;
  const titleGrade = (String(r.title).match(/kindergarten|grade\s*\d/i) || [""])[0];
  const foreign = subjectHints.filter(([re, label]) => {
    if (!titleGrade) return false;
    if (String(r.title).toLowerCase().includes(label.toLowerCase().replace("grade ", "grade"))) return false;
    // count occurrences in head
    return re.test(r.head) && !String(r.title).toLowerCase().includes(label.toLowerCase().slice(0, 8));
  });
  // More useful: math book shouldn't open with reading-writing chapter title
  console.log(`  #${id} title="${String(r.title).slice(0, 40)}" → ${firstChapter(r.head)}`);
}

await c.end();
console.log("\nDone.");
