import "./load-env.ts";

const PROD = "https://ebookgamez.com";
const password = process.env.ADMIN_PASSWORD!;

const login = await fetch(`${PROD}/api/admin/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ password }),
});
const { token } = await login.json();

// Cursor placer titles that should NEVER be published yet
const cursorPlacerTitles = [
  "Grade 4 Social Studies: Complete School Year",
  "Grade 5 Reading & Writing: Complete School Year",
  "Grade 5 Mathematics: Complete School Year",
  "Solar & Renewable Energy Tech Intro",
  "Bookkeeping for Small Business",
  "HVAC Fundamentals",
  "Algebra I",
  "College Composition I",
];

// Titles that ARE finished on Cursor (729-747)
const finishedTitles = [
  "Grade 3 Mathematics: Complete School Year",
  "Grade 3 Science: Complete School Year",
  "Grade 3 Social Studies: Complete School Year",
  "Grade 4 Reading & Writing: Complete School Year",
  "Grade 4 Mathematics: Complete School Year",
  "Grade 4 Science: Complete School Year",
  "Kindergarten Reading & Writing: Complete School Year",
];

async function exportTitles(titles: string[]) {
  const res = await fetch(`${PROD}/api/admin/export-drafts-for-pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-admin-token": token },
    body: JSON.stringify({ titles, limit: 20 }),
  });
  const json = await res.json();
  return json.drafts || [];
}

console.log("=== Are Cursor DRAFT placers published on LIVE? (should be NO) ===");
const placersOnLive = await exportTitles(cursorPlacerTitles);
if (!placersOnLive.length) {
  console.log("None of those placer titles are published+content on live. GOOD.");
} else {
  for (const d of placersOnLive) {
    const w = String(d.content || "").trim().split(/\s+/).filter(Boolean).length;
    console.log(`UNEXPECTED live#${d.liveDraftId ?? d.id} w=${w} | ${d.title}`);
  }
}

console.log("\n=== Finished Cursor schoolbooks on LIVE (IDs will be >747 — that's OK) ===");
const finished = await exportTitles(finishedTitles);
for (const d of finished) {
  const w = String(d.content || "").trim().split(/\s+/).filter(Boolean).length;
  console.log(`live#${d.liveDraftId ?? d.id} w=${w} published | ${d.title}`);
}

// Recent published on live — show high IDs
const recent = await fetch(`${PROD}/api/admin/export-drafts-for-pull`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-admin-token": token },
  body: JSON.stringify({ mode: "recent", limit: 20 }),
});
const recentJson = await recent.json();
const recentDrafts = recentJson.drafts || [];
console.log("\n=== Live recent published (note: 'recent' sorts by publishedAt, not max id) ===");
const high = [...recentDrafts].sort(
  (a: any, b: any) => Number(b.liveDraftId ?? b.id) - Number(a.liveDraftId ?? a.id),
);
for (const d of high.slice(0, 15)) {
  console.log(`live#${d.liveDraftId ?? d.id} | ${String(d.title).slice(0, 55)}`);
}

console.log(`\nHighest liveDraftId in this recent sample: ${Math.max(...high.map((d: any) => Number(d.liveDraftId ?? d.id)))}`);
console.log(`
KEY POINT:
- Live draft ID 783 ≠ Cursor draft ID 783
- Live #783 = Grade 3 Math (finished) = Cursor #742
- Cursor #783 might be a cover-only college/trade placer
- Same number, different databases, different books
`);
