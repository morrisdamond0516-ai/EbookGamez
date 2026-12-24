/**
 * Broad local scan: which published drafts look uploadable to KDP today
 * (complete manuscript + ending + cover), ranked by commercial genre.
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { sql } from "drizzle-orm";

function chapterCount(content: string): number {
  return new Set([...content.matchAll(/^#{1,3}\s*Chapter\s+(\d+)\b/gim)].map((m) => m[1])).size;
}

function hasEndingSignal(content: string): boolean {
  const tail = content.slice(-1200).toLowerCase();
  return (
    /the end\b/.test(tail) ||
    /happily/.test(tail) ||
    /epilogue/.test(tail) ||
    /chose this|walked (on|home|away)|together\./.test(tail) ||
    /final|last|forever|peace|home\.|continued|amen\b/.test(tail) ||
    content.length > 250000 // long books usually finished enough to package
  );
}

function moneyTier(genre: string, title: string): number {
  const g = `${genre} ${title}`.toLowerCase();
  if (/erotica|explicit/.test(g)) return 0; // skip
  if (/romance|romantasy|love story/.test(g)) return 1;
  if (/thriller|mystery|suspense|horror/.test(g)) return 2;
  if (/science fiction|sci-?fi|fantasy|cyberpunk|noir/.test(g)) return 3;
  if (/cookbook|meal prep|air fryer/.test(g)) return 4;
  if (/workbook|journal|planner/.test(g)) return 5;
  if (/coloring/.test(g)) return 9; // not kindle
  if (/textbook|kindergarten|grade \d|education/.test(g)) return 6;
  if (/glp-1|perimenopause|anxiety|adhd|weight loss|medical/.test(g)) return 8; // hold risk
  if (/plumbing|hvac|electrical|wiring/.test(g)) return 7;
  if (/fiction|novel/.test(g)) return 3;
  return 5;
}

async function main() {
  const rows = await db
    .select({
      id: draftEbooks.id,
      title: draftEbooks.title,
      genre: draftEbooks.genre,
      status: draftEbooks.status,
      cover: draftEbooks.coverUrl,
      bg: draftEbooks.backgroundUrl,
      len: sql<number>`length(coalesce(${draftEbooks.content}, ''))`,
    })
    .from(draftEbooks)
    .where(
      sql`${draftEbooks.status} IN ('published','ready')
          AND length(coalesce(${draftEbooks.content}, '')) > 180000`,
    )
    .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
    .limit(400);

  type Cand = {
    id: number;
    title: string;
    genre: string;
    words: number;
    chapters: number;
    tier: number;
    cover: boolean;
    ending: boolean;
  };
  const cands: Cand[] = [];

  for (const r of rows) {
    const [full] = await db
      .select({ content: draftEbooks.content })
      .from(draftEbooks)
      .where(sql`${draftEbooks.id} = ${r.id}`)
      .limit(1);
    const content = full?.content || "";
    const words = content.trim().split(/\s+/).filter(Boolean).length;
    if (words < 25000) continue;
    const tier = moneyTier(r.genre || "", r.title || "");
    if (tier >= 8) continue; // skip high-risk / coloring for "upload today money"
    const chapters = chapterCount(content);
    if (chapters > 0 && chapters < 8 && words < 45000) continue;
    cands.push({
      id: r.id,
      title: r.title,
      genre: r.genre || "",
      words,
      chapters,
      tier,
      cover: !!(r.cover || r.bg),
      ending: hasEndingSignal(content),
    });
  }

  cands.sort((a, b) => a.tier - b.tier || b.words - a.words);

  const byTier: Record<number, Cand[]> = {};
  for (const c of cands) {
    (byTier[c.tier] ||= []).push(c);
  }

  console.log(`Scanned ${rows.length} long published/ready drafts`);
  console.log(`Candidates after filters: ${cands.length}`);
  console.log(`With cover: ${cands.filter((c) => c.cover).length}`);
  console.log("");

  const labels: Record<number, string> = {
    1: "ROMANCE (usually best fiction money)",
    2: "THRILLER / MYSTERY / HORROR",
    3: "SCI-FI / FANTASY / OTHER FICTION",
    4: "COOKBOOKS (need recipe care)",
    5: "OTHER / HOW-TO / WORKBOOK-ISH",
    6: "KIDS / SCHOOL (better paperback)",
    7: "DIY TRADE",
  };

  for (const tier of [1, 2, 3, 4, 5, 6, 7]) {
    const list = byTier[tier] || [];
    if (!list.length) continue;
    console.log(`\n=== ${labels[tier]} — ${list.length} titles ===`);
    for (const c of list.slice(0, 25)) {
      console.log(
        `draft ${c.id} | ~${c.words}w | ch${c.chapters || "?"} | cover=${c.cover} | end~${c.ending} | ${c.genre} | ${c.title.slice(0, 80)}`,
      );
    }
    if (list.length > 25) console.log(`  ... +${list.length - 25} more`);
  }

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
