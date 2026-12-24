import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq } from "drizzle-orm";
import { resolveOneIllustrationMarker } from "../server/contentStudio";

/**
 * Replace Luna's first bedroom image (still contains a telescope in the corner).
 * Surrounding prose is about fear of the dark / bedroom night — not astronomy gear.
 */
const DRAFT_ID = 724;
const BAD_FILE = "illust-1783575913314-0.png";
const CAPTION =
  "Luna tucked in bed at night in her cozy bedroom, quilt pulled up, stuffed animals nearby, looking toward a starry window — children's storybook scene, NO telescope, NO science equipment, NO educational diagram";

const [draft] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, DRAFT_ID));
if (!draft?.content) throw new Error("Draft 724 not found");

let content = draft.content;
const markerRe = new RegExp(
  `\\[ILLUSTRATION:\\s*[^\\]]*${BAD_FILE.replace(/\./g, "\\.")}[^\\]]*\\]`,
  "i",
);
if (!markerRe.test(content)) {
  throw new Error(`Marker for ${BAD_FILE} not found in draft ${DRAFT_ID}`);
}

content = content.replace(markerRe, `[ILLUSTRATION: ${CAPTION}]`);
await db.update(draftEbooks).set({ content }).where(eq(draftEbooks.id, DRAFT_ID));
console.log("Reset telescope bedroom image to pending caption.");

const { content: updated, filename } = await resolveOneIllustrationMarker(
  content,
  CAPTION,
  draft.genre || "Children's Fiction",
  draft.title || "Luna and the Starwhale",
  DRAFT_ID,
);
console.log(`New image: ${filename}`);
console.log("Done — re-push / upload this file to live when ready.");
