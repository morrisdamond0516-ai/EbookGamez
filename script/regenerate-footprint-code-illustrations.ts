import { createHash } from "node:crypto";
import OpenAI from "openai";
import {
  downloadBufferFromObjStore,
  getObjStoreBucketName,
  objStoreExists,
  uploadToObjStore,
} from "../server/objectStorage";

const model = "gpt-image-2.6-sunburst";
const title = "The Footprint Code: A Dinosaur Mystery Activity Book";

const illustrations = [
  ["illust-1783424419312-0.png", "Full-page Case File #1 opener in a kid-friendly detective activity-book style."],
  ["illust-1783424476177-1.png", "Scene Scan: Find 12 Clues. An overhead view of the Nest Museum exhibit room, with many distinct objects to inspect."],
  ["illust-1783424524583-2.png", "A Suspect Lineup Board, like a corkboard with four framed friendly dinosaur portraits: Trina Triceratops, Stego Stan, Mira Maiasaura, and Skitter the Compsognathus."],
  ["illust-1783424576031-3.png", "A reusable Clue Recap case-file panel with clear blank spaces for a child to write."],
  ["illust-1783424616222-4.png", "Detective Focus Mode: 10-Second Scan. A kid-friendly infographic with a calm dinosaur detective and a simple scan path around the page edges."],
  ["illust-1783424669063-5.png", "A busy Nest Museum exhibit hall after closing, designed as a find-the-clues activity with evidence and harmless background noise."],
  ["illust-1783424716411-6.png", "A two-panel spot-the-difference activity: the same museum exhibit hall in the morning and after the lights flicker, with a few clear visual changes."],
  ["illust-1783424764651-7.png", "A printable Detective Focus Badge activity page with a large blank badge shape and space to write."],
  ["illust-1783424818028-8.png", "A full-page kid-friendly detective scene at a muddy riverbank at twilight, with a trail of dinosaur footprints."],
  ["illust-1783424867533-9.png", "Footprint Alphabet Key: a clean printable page with 26 distinct, simple dinosaur footprint symbols arranged in a grid and blank letter spaces."],
  ["illust-1783424915035-10.png", "Clue vs Noise in Mud: a two-panel comparison showing six clear dinosaur footprints as useful evidence on one side and distracting mud marks on the other."],
  ["illust-1783424963898-11.png", "Build Your Own Cipher: a clean printable template with blank symbol boxes and writing lines."],
  ["illust-1783425014646-12.png", "A full-page illustration of the Nest Museum archive room, with fossil boxes, shelves, maps, and a detective notebook."],
  ["illust-1783425061850-13.png", "A kid-friendly two-panel matching activity with dinosaur fossil silhouettes, matching cards, and generous blank answer spaces."],
  ["illust-1783425109470-14.png", "A bright sticker-style Odd One Out activity with three separate picture sets, each containing one visually different item."],
  ["illust-1783425162191-15.png", "A full-page kid-friendly detective stakeout outside the Nest Museum at night, with Rex and Pip watching from a safe distance."],
  ["illust-1783425204266-16.png", "Two-Minute Retry Rule: a clean graphic poster with a large stopwatch showing 2:00 and a few simple step icons."],
  ["illust-1783425259439-17.png", "A portrait activity page with three stacked stakeout scenes labeled Dusk, Midnight, and Dawn, each showing the same museum location at a different time."],
  ["illust-1783425313556-18.png", "A half-page Case Closed celebration: friendly dinosaur detectives Rex and Pip high-five in the museum lobby beside a closed case file."],
  ["illust-1783425369563-19.png", "A full-page Dawn Discovery scene outside the Nest Museum, with soft sunrise light, footprints, and a newly noticed clue."],
  ["illust-1783425418908-20.png", "Legend Check: Catch the Lying Map. A clear activity infographic with a simple map, a four-symbol legend, and a few mismatched symbols to spot."],
  ["illust-1783425478365-21.png", "A full-page jungle-themed rules-based maze with a clear start, finish, three clue icons, and a safe path."],
  ["illust-1783425528167-22.png", "Alibi Triple: a kid-friendly detective infographic with three simple evidence panels and blank spaces for notes."],
  ["illust-1783425573987-23.png", "A reusable detective workbook page-header template with a small footprint motif and a large blank title area."],
  ["illust-1783425621413-24.png", "A kid-friendly logic-grid activity page with dinosaur portraits for Trina, Stego Stan, Mira, and Skitter, plus a large blank grid."],
  ["illust-1783425674827-25.png", "A small three-panel kid-friendly detective comic: Pip makes a silly accusation, Rex points to evidence, and Pip revises the theory."],
  ["illust-1783425729061-26.png", "A full-page Stamina Scale poster for young detectives, with three clear levels and friendly visual icons."],
  ["illust-1783425785977-27.png", "A portrait Look Longer Warm-Up puzzle page with a noir-style museum desk, a magnifying glass, and small visual details near the edges to find."],
  ["illust-1783425833761-28.png", "Decoder Gadget: Window Strip. A printable activity layout with a cut-out window strip, footprint symbols, and blank decoding spaces."],
  ["illust-1783425876631-29.png", "Double-Lock Overlay Clue: a kid-friendly layered-message activity with a bold 8-by-8 letter grid and a separate blank overlay area."],
  ["illust-1783425925054-30.png", "Evidence Marks Legend: a full-page kid detective notebook poster showing clear checkmark, X, circle, and arrow symbols."],
  ["illust-1783425969908-31.png", "A two-section Detective Log activity page designed like a case-file clipboard, with eight numbered rows and a signature line."],
  ["illust-1783426021890-32.png", "Museum Alley Before and After: two side-by-side views of a museum alley with a few clear changes for a spot-the-difference activity."],
  ["illust-1783426069905-33.png", "Fix the Legend: a kid-friendly map activity page with a boxed four-symbol legend, a simple map, and blank answer spaces."],
  ["illust-1783426120617-34.png", "A full-page Suspect Board corkboard inside the Nest Museum hallway, with four friendly dinosaur portraits connected to evidence cards."],
  ["illust-1783426170625-35.png", "A two-panel activity illustration of Rex and Pip beside a museum corkboard, carefully checking evidence before reaching a conclusion."],
  ["illust-1783426227103-36.png", "The reveal scene inside the museum backstage area, showing a friendly dinosaur prankster, a safe padded egg basket, and surprised but relieved detectives."],
  ["illust-1783426276033-37.png", "Design a Safe Mystery Game: a clean worksheet page with three large question boxes, simple safety icons, and writing lines."],
  ["illust-1783426321032-38.png", "A full-page Rulebook spread styled like a kid detective's case journal, with a notebook, footprint icons, and blank checklist areas."],
  ["illust-1783426370866-39.png", "A two-panel Rookie Mistakes Dossier activity layout like a detective case folder, with a simple grid and space to show a corrected step."],
  ["illust-1783426428800-40.png", "A crowded Clues vs Noise jungle-floor activity scene with footprints, leaves, a crate, a sign, and other distinct items to circle."],
  ["illust-1783426480450-41.png", "A portrait muddy riverbank at twilight with a clear trail of stylized dinosaur footprints leading toward a distant museum."],
  ["illust-1783426530540-42.png", "Footprint Cipher Key: a clean printable page showing five distinct footprint features, each paired with a blank letter box."],
  ["illust-1783426574436-43.png", "A one-page C.I.P.H.E.R. detective routine poster with six simple step icons and generous blank space."],
  ["illust-1783426621060-44.png", "Build Your Own Cipher: a printable template with eight empty stamp boxes for drawing footprint symbols and writing the decoded message."],
] as const;

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

async function main() {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured; no images were generated.");
  }
  if (!getObjStoreBucketName()) {
    throw new Error("Object Storage is not configured; no images were generated.");
  }

  const presence = await Promise.all(
    illustrations.map(async ([filename]) => [filename, await objStoreExists(`public/illustrations/${filename}`)] as const),
  );
  const existing = presence.filter(([, exists]) => exists).map(([filename]) => filename);
  if (existing.length) {
    throw new Error(
      `Stopped without overwriting existing objects (${existing.length}): ${existing.join(", ")}`,
    );
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const generated: Array<{ filename: string; buffer: Buffer }> = [];

  for (let i = 0; i < illustrations.length; i++) {
    const [filename, description] = illustrations[i];
    const prompt = [
      `Create a portrait 2:3 printed-page illustration for the children's activity book "${title}".`,
      "Use a consistent, polished kid-friendly dinosaur detective mystery style: expressive friendly dinosaurs, clean ink outlines, warm paper tones, navy and amber accents, and uncluttered composition.",
      "Keep important artwork well inside the page edges. Do not depict danger, frightening violence, or real people.",
      "This image sits beside the book's written instructions. Make the visual activity useful, but do not add dense instructions, tiny text, random letters, or fake page numbers. Use only a short exact heading when one is explicitly named; otherwise leave text areas blank.",
      description,
    ].join(" ");

    console.log(`[Footprint Code] Generating image ${i + 1}/${illustrations.length}: ${filename}`);
    const response = await client.images.generate({
      model,
      prompt,
      n: 1,
      size: "1024x1536",
      quality: "medium",
    });
    const data = response.data?.[0]?.b64_json;
    if (!data) throw new Error(`No image data returned for ${filename}; nothing has been uploaded.`);
    const buffer = Buffer.from(data, "base64");
    if (buffer.length < 1000 || buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
      throw new Error(`Generated file validation failed for ${filename}; nothing has been uploaded.`);
    }
    generated.push({ filename, buffer });
  }

  const appearedDuringGeneration = await Promise.all(
    generated.map(async ({ filename }) => [filename, await objStoreExists(`public/illustrations/${filename}`)] as const),
  );
  const conflicts = appearedDuringGeneration.filter(([, exists]) => exists).map(([filename]) => filename);
  if (conflicts.length) {
    throw new Error(
      `Stopped before upload because these objects appeared during generation: ${conflicts.join(", ")}`,
    );
  }

  let uploaded = 0;
  for (const { filename, buffer } of generated) {
    const ok = await uploadToObjStore(buffer, `public/illustrations/${filename}`, "image/png");
    if (!ok) {
      throw new Error(`Upload stopped at ${filename}; ${uploaded}/${generated.length} images uploaded.`);
    }
    const saved = await downloadBufferFromObjStore(`/objstore/illustrations/${filename}`);
    if (!saved || sha256(saved) !== sha256(buffer)) {
      throw new Error(`Live object verification failed for ${filename}; ${uploaded}/${generated.length} verified.`);
    }
    uploaded++;
    console.log(`[Footprint Code] Uploaded and verified ${uploaded}/${generated.length}: ${filename}`);
  }

  console.log(`[Footprint Code] Complete: ${uploaded} replacement illustrations are live.`);
}

main().catch((error) => {
  console.error("[Footprint Code] Restore stopped:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
