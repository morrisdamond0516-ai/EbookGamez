import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "../shared/schema";
import { eq, sql } from "drizzle-orm";

const FICTION = [
  { catalogId: 620, draftId: 630, title: "Bookshop on Maple Street" },
  { catalogId: 678, draftId: 629, title: "Dancing in the Rain" },
  { catalogId: 658, draftId: 635, title: "House That Remembers" },
  { catalogId: 626, draftId: 640, title: "Memory Merchant" },
  { catalogId: 711, draftId: 708, title: "Neighbor's Lie" },
  { catalogId: 713, draftId: 709, title: "Last Upload" },
];

const SEX_RE =
  /\b(cock|cunt|pussy|fuck(?:ing|ed)?|orgasm|climax(?:ed)?|penetrat(?:e|ion|ed)|thrust(?:ed|ing)?|moaned|nipples?|erection|blow\s*job|hand\s*job|cum(?:ming)?|make\s+love|had\s+sex|sexual(?:ly)?|naked\s+body|between\s+(?:her|his)\s+legs)\b/gi;

const VIOLENCE_RE = /\b(murder|killed|blood|stabbed|gunshot|torture|rape|assault)\b/gi;

async function scanOne(draftId: number, label: string) {
  const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, draftId)).limit(1);
  if (!d?.content) {
    console.log(`\n${label}: MISSING`);
    return;
  }
  const c = d.content;
  const sexHits = c.match(SEX_RE) || [];
  const uniqueSex = [...new Set(sexHits.map((s) => s.toLowerCase()))];
  const violence = (c.match(VIOLENCE_RE) || []).length;
  const words = c.trim().split(/\s+/).length;

  // Sample a few sex contexts
  const samples: string[] = [];
  for (const m of c.matchAll(SEX_RE)) {
    if (samples.length >= 3) break;
    const i = m.index || 0;
    samples.push(c.slice(Math.max(0, i - 40), i + 60).replace(/\s+/g, " "));
  }

  console.log(`\n=== #? ${label} (draft ${draftId}) ===`);
  console.log(`words=${words} sexTermHits=${sexHits.length} unique=[${uniqueSex.slice(0, 12).join(", ")}] violenceHits~${violence}`);
  for (const s of samples) console.log("  sample:", s);
}

async function findMoreCandidates() {
  console.log("\n\n=== OTHER COMPLETE-ISH CANDIDATES (local) ===");
  const rows = await db
    .select({
      id: draftEbooks.id,
      title: draftEbooks.title,
      status: draftEbooks.status,
      genre: draftEbooks.genre,
      len: sql<number>`length(coalesce(${draftEbooks.content}, ''))`,
    })
    .from(draftEbooks)
    .where(
      sql`length(coalesce(${draftEbooks.content}, '')) > 200000
          AND ${draftEbooks.status} IN ('published','ready')
          AND (
            lower(${draftEbooks.genre}) LIKE '%romance%'
            OR lower(${draftEbooks.genre}) LIKE '%thriller%'
            OR lower(${draftEbooks.genre}) LIKE '%horror%'
            OR lower(${draftEbooks.genre}) LIKE '%mystery%'
            OR lower(${draftEbooks.genre}) LIKE '%science%'
            OR lower(${draftEbooks.genre}) LIKE '%fiction%'
            OR lower(${draftEbooks.title}) LIKE '%romance%'
            OR lower(${draftEbooks.title}) LIKE '%noir%'
            OR lower(${draftEbooks.title}) LIKE '%thriller%'
            OR lower(${draftEbooks.title}) LIKE '%horror%'
            OR lower(${draftEbooks.title}) LIKE '%mystery%'
          )`,
    )
    .orderBy(sql`length(coalesce(${draftEbooks.content}, '')) desc`)
    .limit(25);

  for (const r of rows) {
    console.log(`draft ${r.id} | ${r.len} | ${r.status} | ${r.genre} | ${r.title}`);
  }
}

async function main() {
  for (const b of FICTION) {
    await scanOne(b.draftId, `#${b.catalogId} ${b.title}`);
  }
  await findMoreCandidates();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
