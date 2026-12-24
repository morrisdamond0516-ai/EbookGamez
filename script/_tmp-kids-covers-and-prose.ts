/**
 * Pull covers + prose samples for kids shortlist (no paid API).
 *   npx tsx --import ./script/load-env.ts script/_tmp-kids-covers-and-prose.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks, books } from "@shared/schema";
import { eq } from "drizzle-orm";
import { localCoverPath, coverFilenameFromUrl, draftHasPublishableCover } from "../server/coverStorage";
import { runPublishPipelineGate, getVisualPublishBlockers, scanContentCompleteness } from "../server/contentStudio";
import {
  countResolvedIllustrationMarkers,
  countUnprocessedIllustrationMarkers,
} from "@shared/activityBookContent";

const SHORTLIST = [
  { id: 723, want: true, note: "named MG STEM fantasy" },
  { id: 724, want: true, note: "named bedtime fantasy" },
  { id: 725, want: true, note: "named animal humor" },
  { id: 696, want: true, note: "named chapter book" },
  { id: 444, want: false, note: "SEO title — only if cover+prose excellent" },
  { id: 554, want: false, note: "SEO title" },
  { id: 365, want: false, note: "SEO title" },
  { id: 286, want: false, note: "SEO title" },
  { id: 503, want: false, note: "SEO title" },
];

function extractChapters(content: string): { title: string; body: string }[] {
  const parts = content.split(/(?=^#{1,3}\s+)/m).filter((p) => p.trim());
  return parts.map((p) => {
    const lines = p.split("\n");
    return { title: (lines[0] || "").replace(/^#+\s*/, "").trim(), body: lines.slice(1).join("\n") };
  });
}

function endingLooksComplete(content: string): { ok: boolean; reason: string } {
  const tail = content.trim().slice(-800);
  const cliff =
    /\b(to be continued|continued in|next adventure|see you next|the story continues|but that is another story)\b/i.test(
      tail,
    ) ||
    /\?\s*$/.test(tail.trim()) ||
    /\bas if (time|the world).{0,80}(tripped|might not)\b/i.test(tail) ||
    /\bAnd then .{10,80}(forward|began|opened)\.\s*$/i.test(tail.trim());
  // Soft: last chapter heading
  const chs = extractChapters(content);
  const last = chs[chs.length - 1];
  const lastTitle = last?.title || "";
  if (/epilogue|afterward|the end/i.test(lastTitle)) return { ok: true, reason: `last section: ${lastTitle}` };
  if (cliff) return { ok: false, reason: "ending reads like cliffhanger/open beat" };
  // Prefer calm closure words
  if (/\b(home|together|safe|promise|slept|peace|tomorrow|whole|aye)\b/i.test(tail)) {
    return { ok: true, reason: "closure language in final ~800 chars" };
  }
  return { ok: true, reason: "no obvious cliffhanger markers (manual read still needed)" };
}

async function resolveCoverFile(d: typeof draftEbooks.$inferSelect): Promise<string | null> {
  const url = d.coverUrl || d.backgroundUrl || "";
  const filename = coverFilenameFromUrl(url);
  if (filename) {
    const local = localCoverPath(filename);
    if (fs.existsSync(local)) return local;
    // also try uploads/covers directly
    const alt = path.join(process.cwd(), "uploads", "covers", filename);
    if (fs.existsSync(alt)) return alt;
  }
  // catalog book cover?
  const [book] = await db.select().from(books).where(eq(books.sourceDraftId, d.id));
  if (book?.coverUrl) {
    const fn = coverFilenameFromUrl(book.coverUrl);
    if (fn) {
      const local = localCoverPath(fn);
      if (fs.existsSync(local)) return local;
    }
    // remote?
    if (/^https?:\/\//i.test(book.coverUrl)) {
      try {
        const res = await fetch(book.coverUrl);
        if (res.ok) {
          const out = path.join(process.cwd(), "tmp", "kids-kdp-review", `${d.id}-from-catalog.jpg`);
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
          return out;
        }
      } catch {}
    }
  }
  return null;
}

async function main() {
  const outDir = path.join(process.cwd(), "tmp", "kids-kdp-review");
  fs.mkdirSync(outDir, { recursive: true });
  const report: any[] = [];

  for (const item of SHORTLIST) {
    const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, item.id));
    if (!d) continue;
    const content = d.content || "";
    const chs = extractChapters(content);
    const mid = chs[Math.floor(chs.length / 2)];
    const ending = endingLooksComplete(content);
    const coverPath = await resolveCoverFile(d);
    let coverDest: string | null = null;
    if (coverPath) {
      coverDest = path.join(outDir, `${item.id}-${(d.title || "book").slice(0, 40).replace(/[^a-z0-9]+/gi, "-")}.png`);
      fs.copyFileSync(coverPath, coverDest);
    }

    const structural = await runPublishPipelineGate(d as any, {
      verifyGenre: false,
      dialogueCheck: false,
      climaxCheck: false,
    });
    const visual = getVisualPublishBlockers(content, d.genre || "");
    const scan = await scanContentCompleteness([item.id]);

    // prose quality heuristics (cheap)
    const sample = (mid?.body || content).slice(0, 1800);
    const avgSentence =
      sample
        .split(/[.!?]+/)
        .map((s) => s.trim().split(/\s+/).length)
        .filter((n) => n > 2)
        .reduce((a, b, _, arr) => a + b / arr.length, 0) || 0;
    const kidsVoice =
      /\b(said|asked|whispered|grinned|giggled|mom|dad|school|friend|adventure)\b/i.test(sample);
    const keywordTitle = /for kids|ages \d|stem|eco-adventure|mythology retellings|mindfulness big/i.test(
      d.title || "",
    );

    const row = {
      id: item.id,
      title: d.title,
      note: item.note,
      preferNamed: item.want,
      coverOk: draftHasPublishableCover(d),
      coverFile: coverDest || coverPath || "MISSING",
      words: content.split(/\s+/).filter(Boolean).length,
      chapters: chs.length,
      illusResolved: countResolvedIllustrationMarkers(content),
      illusPending: countUnprocessedIllustrationMarkers(content),
      structuralPass: structural.pass,
      structuralIssues: structural.issues.slice(0, 6),
      visualBlockers: visual.slice(0, 4),
      scanIssues: (scan[0]?.issues || []).slice(0, 6),
      ending,
      keywordTitle,
      kidsVoice,
      avgSentenceLen: Math.round(avgSentence * 10) / 10,
      midChapter: mid?.title,
      sample: sample.replace(/\s+/g, " ").slice(0, 420),
      endingTail: content.trim().slice(-320).replace(/\s+/g, " "),
    };
    report.push(row);

    console.log(`\n#${row.id} ${row.title}`);
    console.log(`  cover=${row.coverFile}`);
    console.log(`  structural=${row.structuralPass} ending=${row.ending.ok} (${row.ending.reason})`);
    console.log(`  illus=${row.illusResolved} pending=${row.illusPending} words=${row.words}`);
    if (!row.structuralPass) console.log(`  issues: ${row.structuralIssues.join("; ")}`);
    console.log(`  mid[${row.midChapter}]: ${row.sample.slice(0, 200)}...`);
  }

  fs.writeFileSync(path.join(outDir, "REPORT.json"), JSON.stringify(report, null, 2));
  // Ranking: named titles first, then cover present, ending ok, structural pass, illus
  const ranked = [...report].sort((a, b) => {
    const score = (r: any) =>
      (r.preferNamed ? 50 : 0) +
      (r.coverOk ? 20 : 0) +
      (r.ending.ok ? 15 : 0) +
      (r.structuralPass ? 15 : 0) +
      (r.illusResolved >= 20 ? 10 : 0) +
      (r.keywordTitle ? -25 : 0) +
      (r.kidsVoice ? 5 : 0);
    return score(b) - score(a);
  });
  console.log("\n=== RANKED PICKS ===");
  for (const r of ranked) {
    console.log(
      `#${r.id} score factors | named=${r.preferNamed} cover=${r.coverOk} end=${r.ending.ok} struct=${r.structuralPass} illus=${r.illusResolved} | ${r.title}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
