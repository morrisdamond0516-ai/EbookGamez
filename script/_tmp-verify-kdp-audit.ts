import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks, books } from "../shared/schema";
import { eq, sql, ilike, or } from "drizzle-orm";

function numberedChapters(content: string): number[] {
  const set = new Set<number>();
  const re = /^#{1,3}\s*Chapter\s+(\d+)\b/gim;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) set.add(parseInt(m[1], 10));
  return [...set].sort((a, b) => a - b);
}

function outlineNums(outline: string | null): number[] {
  if (!outline) return [];
  const set = new Set<number>();
  const re = /(?:^|\n)\s*(?:#{1,3}\s*)?(?:Chapter\s+)?(\d+)[\.:)\s-]/gim;
  // Prefer explicit Chapter N in outline
  const re2 = /Chapter\s+(\d+)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re2.exec(outline))) set.add(parseInt(m[1], 10));
  return [...set].sort((a, b) => a - b);
}

function illCount(content: string): number {
  return (content.match(/\[ILLUSTRATION:/gi) || []).length;
}

function words(content: string): number {
  return (content || "").trim().split(/\s+/).filter(Boolean).length;
}

async function findDraft(q: string) {
  const rows = await db
    .select()
    .from(draftEbooks)
    .where(ilike(draftEbooks.title, `%${q}%`))
    .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
    .limit(5);
  return rows;
}

async function checkById(id: number, label: string) {
  const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, id)).limit(1);
  if (!d) {
    console.log(`\n[${label}] draft #${id} NOT FOUND`);
    return;
  }
  const c = d.content || "";
  const ch = numberedChapters(c);
  const out = outlineNums(d.outline || "");
  const tail = c.slice(-500).replace(/\s+/g, " ");
  console.log(`\n[${label}] draft #${d.id} status=${d.status} title=${d.title}`);
  console.log(`  words=${words(c)} chapters=[${ch.join(",")}] outlineCh=[${out.join(",")}] ill=${illCount(c)}`);
  console.log(`  tail: ${tail.slice(0, 280)}`);
}

async function main() {
  // Hard blockers named in audit
  await checkById(954, "Grade 8 CS");
  await checkById(963, "College Comp I");
  await checkById(957, "HVAC");
  await checkById(959, "Plumbing");
  await checkById(369, "ADHD workbook");

  // Related extras
  await checkById(952, "Grade 6 CS");
  await checkById(951, "CDL");

  // Catalog ID mismatch checks for plumbing/hvac
  for (const id of [730, 735]) {
    const [b] = await db.select().from(books).where(eq(books.id, id)).limit(1);
    console.log(`\n[catalog #${id}] ${b ? `title="${b.title}" sourceDraft=${b.sourceDraftId}` : "NOT FOUND"}`);
  }

  // EPUB illustration embedding claim — quick code grep note printed separately
  // ADHD chapter 6 worksheets
  const [adhd] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, 369)).limit(1);
  if (adhd?.content) {
    const hits = [...adhd.content.matchAll(/^#{1,3}\s*.*Chapter\s*6.*$/gim)].map((m) => m[0]);
    console.log("\n[ADHD] Chapter 6 headings:");
    for (const h of hits) console.log(" ", h);
  }

  // Grade 8 ending intro next material?
  const [g8] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, 954)).limit(1);
  if (g8?.content) {
    const lastChapter = (g8.content.match(/^#{1,3}\s*Chapter\s+10[\s\S]*$/im) || [""])[0].slice(-800);
    console.log("\n[Grade 8] near end of Ch10 region:");
    console.log(lastChapter.replace(/\s+/g, " ").slice(-500));
  }

  const [comp] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, 963)).limit(1);
  if (comp?.content) {
    const hasCh9Ref = /chapter\s*9/i.test(comp.content.slice(-2000));
    console.log(`\n[College Comp] last 2k mentions chapter 9: ${hasCh9Ref}`);
    console.log(comp.content.slice(-400).replace(/\s+/g, " "));
  }

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
