/**
 * Quality preflight for books pulled/pushed across platforms (live ↔ Cursor ↔ Replit)
 * and for KDP / store packaging.
 *
 * Rule: never silently ship a visual/kids book with missing chapter art.
 * Pull and export scripts must call this and surface blockers.
 */
import {
  getVisualPublishBlockers,
  scanContentCompleteness,
} from "./contentStudio";
import { draftHasPublishableCover } from "./coverStorage";
import {
  countResolvedIllustrationMarkers,
  countUnprocessedIllustrationMarkers,
} from "@shared/activityBookContent";
import {
  pictureBookStoreIssues,
  usesPictureBookStoreDesign,
} from "@shared/childrensBookProfiles";
import fs from "fs";
import path from "path";

export type CrossPlatformDraft = {
  id: number;
  title?: string | null;
  topic?: string | null;
  genre?: string | null;
  content?: string | null;
  outline?: string | null;
  coverUrl?: string | null;
  backgroundUrl?: string | null;
  description?: string | null;
  status?: string | null;
};

export type PackQualityResult = {
  draftId: number;
  title: string;
  genre: string;
  pass: boolean;
  /** Hard blockers — do not KDP-pack / do not treat as storefront-complete */
  blockers: string[];
  /** Soft issues — report, but packaging may continue */
  warnings: string[];
  resolvedIllustrations: number;
  pendingIllustrations: number;
  words: number;
};

const ILLUSTRATION_ISSUE_RE =
  /illustration|pending illustration|resolved illustration|visual genre|need at least \d+ for/i;

const HARD_STRUCTURAL_RE =
  /truncated|placeholder|missing chapter|too short|duplicate chapter|out of order|to be continued|ai meta/i;

function isIllustrationBlocker(issue: string): boolean {
  return ILLUSTRATION_ISSUE_RE.test(issue);
}

function isHardStructuralBlocker(issue: string): boolean {
  return HARD_STRUCTURAL_RE.test(issue);
}

/** Outline / Story Architect gaps are common on live→local pulls of already-published books. */
function isOutlineWarning(issue: string): boolean {
  return /story architect outline|instructional outline|satisfactory outline/i.test(issue);
}

/**
 * Pack / cross-platform quality check.
 * Always blocks on missing cover + illustration gaps for visual genres.
 * Does NOT require Story Architect outline (that belongs in full publish gate).
 */
export async function assessDraftPackQuality(
  draft: CrossPlatformDraft,
): Promise<PackQualityResult> {
  const title = draft.title || draft.topic || `Draft #${draft.id}`;
  const genre = draft.genre || "General";
  const content = draft.content || "";
  const words = content.trim() ? content.trim().split(/\s+/).filter(Boolean).length : 0;
  const blockers: string[] = [];
  const warnings: string[] = [];

  const pictureBook = usesPictureBookStoreDesign(content, genre);
  const coloringBook = genre.toLowerCase().includes("coloring");
  if (pictureBook) {
    blockers.push(...pictureBookStoreIssues(content, genre));
  } else if (!coloringBook && words < 1000) {
    blockers.push(`Manuscript too thin (${words} words)`);
  }

  if (!draftHasPublishableCover(draft)) {
    blockers.push("Missing publishable cover");
  }

  const resolvedIllustrations = countResolvedIllustrationMarkers(content);
  const pendingIllustrations = countUnprocessedIllustrationMarkers(content);

  for (const issue of getVisualPublishBlockers(content, genre)) {
    blockers.push(issue);
  }

  if (coloringBook) {
    const pageDir = path.join(process.cwd(), "uploads", "coloring-pages", String(draft.id));
    const localPages = fs.existsSync(pageDir)
      ? fs.readdirSync(pageDir).filter((f) => /^page-\d{3}\.png$/i.test(f)).length
      : 0;
    if (localPages === 0) {
      warnings.push("Coloring pages are stored separately from the manuscript; none cached locally yet");
    }
  }

  const scan = await scanContentCompleteness([draft.id]);
  for (const issue of scan[0]?.issues || []) {
    if (isIllustrationBlocker(issue) || isHardStructuralBlocker(issue)) {
      blockers.push(issue);
    } else if (isOutlineWarning(issue)) {
      warnings.push(issue);
    } else {
      warnings.push(issue);
    }
  }

  // Dedupe
  const uniq = (arr: string[]) => [...new Set(arr.map((s) => s.trim()).filter(Boolean))];
  const blockerList = uniq(blockers);
  const warningList = uniq(warnings);

  return {
    draftId: draft.id,
    title,
    genre,
    pass: blockerList.length === 0,
    blockers: blockerList,
    warnings: warningList,
    resolvedIllustrations,
    pendingIllustrations,
    words,
  };
}

export function formatPackQualityReport(result: PackQualityResult): string {
  const lines = [
    `QUALITY ${result.pass ? "PASS" : "FAIL"} — #${result.draftId} ${result.title}`,
    `genre=${result.genre} words=${result.words} art=${result.resolvedIllustrations} resolved / ${result.pendingIllustrations} pending`,
  ];
  if (result.blockers.length) {
    lines.push("BLOCKERS (do not KDP-pack until fixed):");
    for (const b of result.blockers) lines.push(`  - ${b}`);
  }
  if (result.warnings.length) {
    lines.push("WARNINGS:");
    for (const w of result.warnings) lines.push(`  - ${w}`);
  }
  return lines.join("\n");
}

export function printPackQuality(result: PackQualityResult): void {
  console.log(formatPackQualityReport(result));
}
