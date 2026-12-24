import { extractFirstH1 } from "../server/titleMismatchUtils.ts";

const LIVE = process.env.REPLIT_URL?.replace(/\/$/, "") || "https://ebookgamez.replit.app";
const TITLES = [
  "The Communication Cure: Conflict Resolution Skills for Couples Who Actually Love Each Other",
  "Boundaries Without Guilt: Protecting Your Peace in Every Relationship",
  "The Home Barista Handbook: Espresso, Latte Art, and Coffee Science",
  "Fermentation at Home: Kombucha, Kimchi, Sourdough, and Beyond",
  "The Complete Home Electrical Wiring Guide: Safe DIY from Outlets to Panels",
  "The Vintage Home Revival: Thrifting, Upcycling, and Styling Secondhand Finds",
];

const list = await fetch(`${LIVE}/api/books?limit=1000`).then((r) => r.json());
const books = list.books || list;

console.log("LIVE CHECK — catalog title vs manuscript H1\n");

for (const t of TITLES) {
  const norm = t.trim().toLowerCase();
  const hits = books.filter((b: { title?: string }) => (b.title || "").trim().toLowerCase() === norm);
  console.log(`\n=== ${t.slice(0, 58)} ===`);
  console.log(`catalog rows with this exact title: ${hits.length}`);
  for (const b of hits) {
    let line = `  book #${b.id} visible=${b.visible}`;
    try {
      const p = await fetch(`${LIVE}/api/books/${b.id}/preview`);
      if (!p.ok) {
        console.log(`${line} preview=${p.status}`);
        continue;
      }
      const data = await p.json();
      const content = String(data.content || "");
      const h1 = extractFirstH1(content.slice(0, 1200));
      const match = h1 && h1.trim().toLowerCase() === norm;
      console.log(`${line} h1="${h1?.slice(0, 55)}" MATCH=${match}`);
    } catch (e) {
      console.log(`${line} err=${e instanceof Error ? e.message : e}`);
    }
  }
}
