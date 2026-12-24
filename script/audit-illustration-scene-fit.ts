/**
 * Vision check: does each in-book illustration match surrounding dialogue/prose?
 *
 * Windows (TLS fix required for OpenAI):
 *   node script/run-tsx.mjs script/audit-illustration-scene-fit.ts --draft 725
 *   node script/run-tsx.mjs script/audit-illustration-scene-fit.ts --draft 725 --fix --confirm-fix --max-fixes 3
 *
 * Mac/Linux/Replit:
 *   npx tsx script/audit-illustration-scene-fit.ts --draft 725
 *
 * Writes: script/illustration-scene-fit-report.json
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import OpenAI from "openai";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq, and, or, like, ilike } from "drizzle-orm";
import { resolveOneIllustrationMarker, runPublishPipelineGate } from "../server/contentStudio";

const args = process.argv.slice(2);
function argVal(flag: string) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
}
const draftIdArg = argVal("--draft");
const genreArg = argVal("--genre");
const doAll = args.includes("--all");
const doFix = args.includes("--fix") && args.includes("--confirm-fix");
const limitBooks = argVal("--limit") ? parseInt(argVal("--limit")!, 10) : Infinity;
const maxFixesPerBook = argVal("--max-fixes") ? parseInt(argVal("--max-fixes")!, 10) : 3;
const maxFixesTotal = argVal("--max-total-fixes") ? parseInt(argVal("--max-total-fixes")!, 10) : 15;

const CONTEXT_CHARS = 450;
const REPORT_PATH = path.join(process.cwd(), "script", "illustration-scene-fit-report.json");
/** Fail-twice rule: 2 consecutive API errors OR 2 consecutive regen-still-bad → STOP (no more books/images). */
const MAX_CONSECUTIVE_API_FAILS = 2;
const MAX_CONSECUTIVE_FIX_FAILS = 2;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

type Finding = {
  draftId: number;
  title: string;
  genre: string | null;
  filename: string;
  markerIndex: number;
  before: string;
  after: string;
  match: boolean;
  score: number;
  reason: string;
  suggestedCaption?: string;
};

function extractMarkers(content: string) {
  const out: { full: string; filename: string; index: number }[] = [];
  const re = /\[ILLUSTRATION:\s*([^\]]+)\]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    const inner = m[1].trim();
    const fname = inner.match(/illust-[^\s|"\]]+\.(?:png|jpe?g|webp)/i)?.[0];
    if (!fname) continue;
    out.push({ full: m[0], filename: fname, index: m.index });
  }
  return out;
}

function loadImageDataUrl(filename: string): string | null {
  const local = path.join(process.cwd(), "uploads", "illustrations", filename);
  if (!fs.existsSync(local) || fs.statSync(local).size < 500) return null;
  const buf = fs.readFileSync(local);
  return `data:image/png;base64,${buf.toString("base64")}`;
}

async function judgeImage(opts: {
  title: string;
  genre: string;
  before: string;
  after: string;
  imageDataUrl: string;
}): Promise<{ match: boolean; score: number; reason: string; suggestedCaption: string }> {
  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.1,
    max_tokens: 350,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `You check whether a book illustration is ACCEPTABLE for its surrounding story text.

Return JSON only:
{
  "match": true|false,
  "score": 0-10,
  "reason": "one short sentence",
  "suggestedCaption": "only if match is false — a detailed replacement caption; else empty string"
}

IMPORTANT — we only care about egregious mismatches:
- match=false ONLY if the image has NOTHING to do with the storyline/characters (wrong book vibe entirely: e.g. telescope, microscope, textbook diagram, classroom poster, totally different characters/setting with no story connection).
- match=true if the image is even roughly about the right characters, setting, or story world — even if the exact beat is imperfect, slightly off-moment, or stylistically imperfect.
- Do NOT fail for: imperfect composition, mild beat mismatch, missing a small prop, or "could be more precise."
- Children's fiction hard fail only for: educational diagrams, science equipment, lab gear, telescopes, textbooks, or classroom posters unless the prose explicitly names them.
- When unsure, match=true (prefer keeping existing art).`,
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Book: "${opts.title}" (${opts.genre})

TEXT BEFORE IMAGE:
"""
${opts.before}
"""

TEXT AFTER IMAGE:
"""
${opts.after}
"""

Does this image belong here?`,
          },
          { type: "image_url", image_url: { url: opts.imageDataUrl, detail: "low" } },
        ],
      },
    ],
  });

  const raw = response.choices[0]?.message?.content || "{}";
  const parsed = JSON.parse(raw);
  return {
    match: !!parsed.match,
    score: Number(parsed.score) || 0,
    reason: String(parsed.reason || ""),
    suggestedCaption: String(parsed.suggestedCaption || ""),
  };
}

async function loadDrafts() {
  if (draftIdArg) {
    const id = parseInt(draftIdArg, 10);
    return db.select().from(draftEbooks).where(eq(draftEbooks.id, id));
  }
  if (genreArg) {
    return db
      .select()
      .from(draftEbooks)
      .where(
        and(
          eq(draftEbooks.status, "published"),
          ilike(draftEbooks.genre, `%${genreArg}%`),
          or(
            like(draftEbooks.content, "%/uploads/illustrations/%"),
            like(draftEbooks.content, "%/objstore/illustrations/%"),
          ),
        ),
      );
  }
  if (doAll) {
    return db
      .select()
      .from(draftEbooks)
      .where(
        and(
          eq(draftEbooks.status, "published"),
          or(
            like(draftEbooks.content, "%/uploads/illustrations/%"),
            like(draftEbooks.content, "%/objstore/illustrations/%"),
          ),
        ),
      );
  }
  throw new Error('Pass --draft N, --genre "Children\'s Fiction", or --all');
}

async function main() {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY required");
  if (args.includes("--fix") && !args.includes("--confirm-fix")) {
    console.error(`
--fix requires --confirm-fix (prevents runaway regen loops).

Safe workflow:
  1) Report only:  npx tsx script/audit-illustration-scene-fit.ts --draft 724
  2) Fix capped:   npx tsx script/audit-illustration-scene-fit.ts --draft 724 --fix --confirm-fix --max-fixes 3
  3) Strict gate:  npx tsx script/audit-one-draft.ts 724
  4) Only then push / publish
`);
    process.exit(1);
  }

  let drafts = await loadDrafts();
  drafts = drafts.slice(0, limitBooks);
  console.log(`Scanning ${drafts.length} draft(s)${doFix ? " (fix mode, capped)" : " (report only)"}...\n`);
  if (doFix) {
    console.log(`Fix caps: ${maxFixesPerBook} per book, ${maxFixesTotal} total. Gate runs after each fixed book.\n`);
  }

  const findings: Finding[] = [];
  let checked = 0;
  let mismatches = 0;
  let skippedMissing = 0;
  let consecutiveFails = 0;
  let consecutiveFixFails = 0;
  let fixed = 0;

  function stopAndExit(reason: string, extra: Record<string, unknown> = {}) {
    console.error(`\n🛑 STOPPED (fail-twice rule): ${reason}`);
    console.error("   Diagnose before running more paid vision/image calls.");
    fs.writeFileSync(
      REPORT_PATH,
      JSON.stringify(
        { checked, mismatches, fixed, skippedMissing, findings, stopped: true, stopReason: reason, ...extra },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  for (const draft of drafts) {
    const content = draft.content || "";
    const markers = extractMarkers(content);
    console.log(`#${draft.id} ${draft.title} — ${markers.length} images`);

    let workingContent = content;
    let fixedThisBook = 0;

    for (let mi = 0; mi < markers.length; mi++) {
      const marker = markers[mi];
      const liveMarkers = extractMarkers(workingContent);
      const live = liveMarkers.find((x) => x.filename === marker.filename) || liveMarkers[mi];
      if (!live) continue;

      const imageDataUrl = loadImageDataUrl(live.filename);
      if (!imageDataUrl) {
        skippedMissing++;
        console.log(`  skip missing file ${live.filename}`);
        continue;
      }

      const before = workingContent
        .slice(Math.max(0, live.index - CONTEXT_CHARS), live.index)
        .replace(/\s+/g, " ")
        .trim();
      const after = workingContent
        .slice(live.index + live.full.length, live.index + live.full.length + CONTEXT_CHARS)
        .replace(/\s+/g, " ")
        .trim();

      try {
        const verdict = await judgeImage({
          title: draft.title || "",
          genre: draft.genre || "",
          before,
          after,
          imageDataUrl,
        });
        consecutiveFails = 0;
        checked++;

        const finding: Finding = {
          draftId: draft.id,
          title: draft.title || "",
          genre: draft.genre,
          filename: live.filename,
          markerIndex: mi,
          before: before.slice(-200),
          after: after.slice(0, 200),
          match: verdict.match && verdict.score >= 4,
          score: verdict.score,
          reason: verdict.reason,
          suggestedCaption: verdict.suggestedCaption,
        };
        findings.push(finding);

        if (!finding.match) {
          mismatches++;
          console.log(`  ✗ ${live.filename} score=${verdict.score} — ${verdict.reason}`);

          const canFix =
            doFix &&
            !!verdict.suggestedCaption &&
            fixedThisBook < maxFixesPerBook &&
            fixed < maxFixesTotal;

          if (doFix && !canFix) {
            console.log(
              `    (skip regen — hit fix cap: book ${fixedThisBook}/${maxFixesPerBook}, total ${fixed}/${maxFixesTotal})`,
            );
          }

          if (canFix) {
            const previousFilename = live.filename;
            const previousMarker = live.full;
            const afterClean = after.split(/\[ILLUSTRATION:/i)[0].slice(0, 220);
            // Short pending caption — must NOT contain "]" or resolveOneIllustrationMarker won't find it.
            const pendingId = `REGEN-${draft.id}-${Date.now()}`;
            const sceneBit = `${before.slice(-180)} ${afterClean}`
              .replace(/\s+/g, " ")
              .replace(/\]/g, "")
              .trim()
              .slice(0, 220);
            const caption =
              `${pendingId}: storybook scene for ${draft.title}. Show only: ${sceneBit}`.slice(0, 350);

            const escaped = previousFilename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const markerRe = new RegExp(`\\[ILLUSTRATION:\\s*[^\\]]*${escaped}[^\\]]*\\]`, "i");
            if (!markerRe.test(workingContent)) {
              console.log(`    (skip — marker for ${previousFilename} not found)`);
            } else {
              workingContent = workingContent.replace(markerRe, `[ILLUSTRATION: ${caption}]`);
              await db.update(draftEbooks).set({ content: workingContent }).where(eq(draftEbooks.id, draft.id));
              let newFilename: string | null = null;
              try {
                const { content: updated, filename } = await resolveOneIllustrationMarker(
                  workingContent,
                  caption,
                  draft.genre || "Fiction",
                  draft.title || "Book",
                  draft.id,
                );
                workingContent = updated;
                newFilename = filename;
                await db.update(draftEbooks).set({ content: workingContent }).where(eq(draftEbooks.id, draft.id));
              } catch (genErr: any) {
                workingContent = workingContent.replace(
                  new RegExp(`\\[ILLUSTRATION:\\s*${caption.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]`, "i"),
                  previousMarker,
                );
                await db.update(draftEbooks).set({ content: workingContent }).where(eq(draftEbooks.id, draft.id));
                consecutiveFixFails++;
                console.error(`    regen FAILED: ${genErr.message}`);
                if (consecutiveFixFails >= MAX_CONSECUTIVE_FIX_FAILS) {
                  stopAndExit(`${MAX_CONSECUTIVE_FIX_FAILS} consecutive illustration regenerations failed`, {
                    lastFilename: previousFilename,
                    draftId: draft.id,
                  });
                }
                continue;
              }

              const newUrl = newFilename ? loadImageDataUrl(newFilename) : null;
              if (newUrl) {
                const recheck = await judgeImage({
                  title: draft.title || "",
                  genre: draft.genre || "",
                  before,
                  after: afterClean,
                  imageDataUrl: newUrl,
                });
                const stillBad = !(recheck.match && recheck.score >= 4);
                if (stillBad) {
                  consecutiveFixFails++;
                  console.log(
                    `    → regen ${newFilename} still mismatches (score=${recheck.score}) — ${recheck.reason}`,
                  );
                  if (newFilename) {
                    const newEsc = newFilename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                    workingContent = workingContent.replace(
                      new RegExp(`\\[ILLUSTRATION:\\s*[^\\]]*${newEsc}[^\\]]*\\]`, "i"),
                      previousMarker,
                    );
                    await db
                      .update(draftEbooks)
                      .set({ content: workingContent })
                      .where(eq(draftEbooks.id, draft.id));
                    console.log(`    → reverted to ${previousFilename}`);
                  }
                  if (consecutiveFixFails >= MAX_CONSECUTIVE_FIX_FAILS) {
                    stopAndExit(
                      `${MAX_CONSECUTIVE_FIX_FAILS} consecutive regenerations still mismatched surrounding text`,
                      { lastFilename: newFilename, draftId: draft.id, reason: recheck.reason },
                    );
                  }
                } else {
                  consecutiveFixFails = 0;
                  fixed++;
                  fixedThisBook++;
                  console.log(`    → fixed → ${newFilename} (recheck score=${recheck.score})`);
                }
              } else {
                consecutiveFixFails = 0;
                fixed++;
                fixedThisBook++;
                console.log(`    → fixed → ${newFilename}`);
              }
            }
          }
        } else {
          console.log(`  ✓ ${live.filename} score=${verdict.score}`);
        }
      } catch (err: any) {
        consecutiveFails++;
        console.error(`  API fail on ${live.filename}: ${err.message}`);
        if (err.cause) console.error(`  cause:`, err.cause);
        if (consecutiveFails >= MAX_CONSECUTIVE_API_FAILS) {
          stopAndExit(`${MAX_CONSECUTIVE_API_FAILS} consecutive API/vision failures`, {
            lastFilename: live.filename,
            draftId: draft.id,
            error: err.message,
          });
        }
      }
    }

    if (fixedThisBook > 0) {
      const [fresh] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, draft.id));
      const gate = await runPublishPipelineGate(fresh, { strict: true });
      console.log(
        `  Strict gate after fixes: ${gate.pass ? "PASS" : "FAIL"}` +
          (gate.issues.length ? ` — ${gate.issues.slice(0, 3).join("; ")}` : ""),
      );
      if (!gate.pass) {
        stopAndExit(`strict quality gate failed after fixes on draft #${draft.id}`, {
          draftId: draft.id,
          issues: gate.issues,
        });
      }
    }

    if (fixed >= maxFixesTotal && doFix) {
      console.error(`\nStopped: hit total fix cap (${maxFixesTotal}).`);
      break;
    }
  }

  const report = {
    exportedAt: new Date().toISOString(),
    checked,
    mismatches,
    fixed,
    skippedMissing,
    findings: findings.filter((f) => !f.match),
    allFindings: findings,
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`\nDone. Checked ${checked}, mismatches ${mismatches}, fixed ${fixed}, missing files ${skippedMissing}`);
  console.log(`Report: ${REPORT_PATH}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
