/**
 * Manual "Resume now" + preview. Resume runs ONLY when the admin clicks the button (or has turned on the
 * "Resume on server restart" switch). See server/startupFlags.ts.
 */
import { db } from "./storage";
import { draftEbooks, generationJobs } from "@shared/schema";
import { eq, inArray, sql } from "drizzle-orm";
import {
  resumePendingJobs,
  resumeInterruptedDrafts,
  autoResumeTargetedOrBulk,
  autoResumeIllustrations,
  autoResumeBulkPublish,
  getContentGenProgress,
} from "./contentStudio";

const EST_COST_PER_IMAGE = 0.06; // gpt-image medium, rough

export type ResumePreview = {
  pendingJobs: number;
  interruptedDrafts: number;
  bulkWriteQueue: { total: number; completed: number; remaining: number; next: string };
  illustrations: { books: number; images: number; estimatedCostUsd: number };
};

/** Read-only: what a resume WOULD start. Does not generate or spend anything. */
export async function previewResume(): Promise<ResumePreview> {
  const jobs = await db.select({ id: generationJobs.id }).from(generationJobs).where(inArray(generationJobs.status, ["processing", "queued"]));
  const generating = await db.select({ id: draftEbooks.id }).from(draftEbooks).where(eq(draftEbooks.status, "generating"));
  const withMarkers = await db
    .select({ id: draftEbooks.id, content: draftEbooks.content })
    .from(draftEbooks)
    .where(sql`${draftEbooks.content} IS NOT NULL AND ${draftEbooks.content} LIKE '%[ILLUSTRATION:%'`);
  let books = 0, images = 0;
  for (const d of withMarkers) {
    const pending = [...(d.content || "").matchAll(/\[ILLUSTRATION:\s*(.+?)\]/gi)].filter((m) => {
      const s = m[1].trim();
      return !(s.startsWith("/") || s.startsWith("http"));
    }).length;
    if (pending > 0) { books++; images += pending; }
  }
  const p: any = getContentGenProgress();
  return {
    pendingJobs: jobs.length,
    interruptedDrafts: generating.length,
    bulkWriteQueue: {
      total: p.total || 0,
      completed: p.completed || 0,
      remaining: Math.max(0, (p.total || 0) - (p.completed || 0)),
      next: p.nextTitle || "",
    },
    illustrations: { books, images, estimatedCostUsd: Math.round(images * EST_COST_PER_IMAGE) },
  };
}

let running = false;
export function isResumeRunning() { return running; }

/** The actual resume. Only ever called from the admin button or the (opt-in) boot switch. */
export async function runResume(trigger: "button" | "boot"): Promise<void> {
  if (running) { console.log("[Resume] already running — ignoring"); return; }
  running = true;
  console.log(`[Resume] started (${trigger})`);
  try {
    const resumed = await resumePendingJobs();
    if (resumed > 0) console.log(`[Resume] resumed ${resumed} pending generation job(s)`);
    const draftResumed = await resumeInterruptedDrafts();
    if (draftResumed > 0) console.log(`[Resume] resuming ${draftResumed} interrupted draft(s)`);
    await autoResumeTargetedOrBulk();
    await autoResumeIllustrations();
    await autoResumeBulkPublish();
  } catch (err) {
    console.error("[Resume] error:", err);
  } finally {
    running = false;
  }
}
