import "./load-env.ts";

const PROD = "https://ebookgamez.com";
const password = process.env.ADMIN_PASSWORD!;

const loginResp = await fetch(`${PROD}/api/admin/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ password }),
});
const { token } = await loginResp.json();

const checks = [
  "Grade 3 Mathematics: Complete School Year",
  "Grade 3 Science: Complete School Year",
  "Grade 4 Science: Complete School Year",
  "Grade 4 Mathematics: Complete School Year",
  "Kindergarten Reading & Writing: Complete School Year",
];

const res = await fetch(`${PROD}/api/admin/export-drafts-for-pull`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-admin-token": token },
  body: JSON.stringify({ titles: checks, limit: 20 }),
});
const { drafts } = await res.json();

console.log("=== LIVE content sniff (by title) ===");
for (const title of checks) {
  const d = (drafts || []).find(
    (x: any) => String(x.title).trim().toLowerCase() === title.toLowerCase(),
  );
  if (!d) {
    console.log(`MISSING: ${title}`);
    continue;
  }
  const ch = (String(d.content || "").match(/##\s*Chapter\s+\d+[^\n]*/i) || ["(none)"])[0];
  const words = String(d.content || "").trim().split(/\s+/).filter(Boolean).length;
  console.log(`live#${d.liveDraftId ?? d.id} w=${words}`);
  console.log(`  title: ${d.title}`);
  console.log(`  opens: ${ch.slice(0, 90)}`);
}
