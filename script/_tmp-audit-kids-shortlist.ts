/**
 * Deep audit of children's fiction shortlist for KDP.
 *   npx tsx --import ./script/load-env.ts script/_tmp-audit-kids-shortlist.ts
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import { db } from "../server/storage";
import { draftEbooks, books } from "@shared/schema";
import { eq } from "drizzle-orm";
import { runPublishPipelineGate } from "../server/contentStudio";
import { draftHasPublishableCover } from "../server/coverStorage";
import {
  countResolvedIllustrationMarkers,
  countUnprocessedIllustrationMarkers,
} from "@shared/activityBookContent";

const IDS = [723, 724, 725, 696, 444, 554, 365, 286, 503, 727];

function cleanDesc(d: string | null | undefined): string {
  if (!d) return "";
  return d
    .replace(/---PROD_SYNC---[\s\S]*?(?=---|\$)/g, "")
    .replace(/---WRITING_BRIEF_START---[\s\S]*?---WRITING_BRIEF_END---/g, "")
    .replace(/---TITLE_REPAIR---[\s\S]*?---END_TITLE_REPAIR---/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchCover(url: string, outPath: string): Promise<boolean> {
  try {
    if (!url) return false;
    if (url.startsWith("data:")) {
      const b64 = url.split(",")[1];
      if (!b64) return false;
      fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
      return true;
    }
    const res = await fetch(url);
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(outPath, buf);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const outDir = path.join(process.cwd(), "tmp", "kids-kdp-review");
  fs.mkdirSync(outDir, { recursive: true });

  for (const id of IDS) {
    const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, id));
    if (!d) {
      console.log(`\n#${id} NOT FOUND`);
      continue;
    }
    const [book] = await db.select().from(books).where(eq(books.sourceDraftId, id));
    const content = d.content || "";
    const words = content.split(/\s+/).filter(Boolean).length;
    const resolved = countResolvedIllustrationMarkers(content);
    const unresolved = countUnprocessedIllustrationMarkers(content);
    const chapters = (content.match(/^#{1,3}\s+/gm) || []).length;
    const dialogueQuotes = (content.match(/[""][^""]{8,}[""]/g) || []).length;
    const coverOk = draftHasPublishableCover(d);
    const coverUrl = d.coverUrl || d.backgroundUrl || "";
    const coverPath = path.join(outDir, `${id}-cover.jpg`);
    const gotCover = await fetchCover(coverUrl, coverPath);

    console.log(`\n========== #${id} ${d.title} ==========`);
    console.log(`genre=${d.genre} status=${d.status} catalog=${book?.id ?? "-"} visible=${book?.visible ?? "-"}`);
    console.log(`coverOk=${coverOk} coverSaved=${gotCover} style=${d.coverStyleId || "-"}`);
    console.log(`words=${words} chapters~=${chapters} dialogueQuotes~=${dialogueQuotes}`);
    console.log(`illustrations resolved=${resolved} unresolved=${unresolved}`);
    console.log(`desc: ${cleanDesc(d.description).slice(0, 220)}`);

    // Ending sniff
    const tail = content.slice(-1200).replace(/\s+/g, " ");
    console.log(`ending sniff: ...${tail.slice(-280)}`);

    try {
      const gate = await runPublishPipelineGate(d as any, { strict: true });
      console.log(`STRICT GATE: pass=${gate.pass} score=${(gate as any).score ?? "-"}`);
      const reasons = (gate as any).reasons || (gate as any).failures || (gate as any).issues || [];
      if (Array.isArray(reasons) && reasons.length) {
        for (const r of reasons.slice(0, 8)) console.log(`  - ${typeof r === "string" ? r : JSON.stringify(r)}`);
      } else {
        console.log(`  gate keys: ${Object.keys(gate).join(", ")}`);
        console.log(`  ${JSON.stringify(gate).slice(0, 500)}`);
      }
    } catch (e: any) {
      console.log(`STRICT GATE ERROR: ${e?.message || e}`);
    }
  }

  console.log(`\nCovers saved under ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
