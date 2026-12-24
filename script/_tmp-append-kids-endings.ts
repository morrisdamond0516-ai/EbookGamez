/**
 * Append outline-faithful closing chapters for kids books that stop mid-climax.
 * No OpenAI — prose written from stored outlines.
 *
 *   npx tsx --import ./script/load-env.ts script/_tmp-append-kids-endings.ts
 */
import "./load-env.ts";
import { db } from "../server/storage";
import { draftEbooks } from "@shared/schema";
import { eq } from "drizzle-orm";

const CLOCKWORK_ENDING = `

## Chapter 14: Winding the Heart Together

They did not stop running until the trees opened into the Heart Clearing.

The Forest Heart stood in the middle like a giant seed made of brass and living wood. Its tick was uneven—brave, then thin, then brave again. Villagers crowded the edge of the circle. Clockwork animals waited in a loose ring, eyes glowing soft blue and gold. Orin held the leaf-shaped winding key with both hands, as if it might fly away if he blinked.

Juni set the instruction rings on a flat stone. Tomas counted them twice. Lark waved people into places without shouting, which was new for Lark and somehow louder than shouting.

“Not faster,” Juni said, loud enough for everyone. “Together.”

Orin nodded. The key settled into the Heart with a click that sounded like a promise deciding to stay.

Tomas raised his hand. “One—two—three—hold—now.”

Hands turned. Small hands. Large hands. Hands that smelled like bread flour and lantern oil. The ground hummed. Brass warmed under their palms. Somewhere far off, a bird tried a note and almost finished it.

The Heart caught.

Then it slipped.

One ring gap glowed empty, like a missing tooth in a smile.

Vesper stepped forward. The fox’s blue eye-light was steady.

“Final… sequence,” Vesper said. “Inside… me. Not… sacrifice. Connection.”

Juni knelt. “We’ll put it back after.”

“I… know,” Vesper said. “Together.”

Juni opened the small plate on Vesper’s side—careful, gentle, the way you open a story you’re not ready to finish. The engraved plate slid free, cool as river stone. She fitted it into the Heart.

“One—two—three—hold—now,” Tomas said again.

This time the tick… tock… landed like a calm breath.

Light ran through the forest veins—gold, then warmer gold. Leaves shimmered. Birds lifted like sparks. Shadows lined up the way shadows are supposed to. The world felt right, the way a tool feels right when it finally fits your hand.

Juni pressed the plate back into Vesper. The fox leaned into her knuckles once, like a thank-you that didn’t need extra words.

Orin’s eyes were wet, but he was smiling. “I thought holding it alone would keep it safe.”

Juni stood. “Things stay safer when more people know how to hold them.”

Around them, the clearing filled with ordinary magic: people talking, animals settling, the Heart keeping time like a friend who had remembered how to listen.

## Chapter 15: The Clockwork Forest

By the next week, the Assembly Grove looked less like a sentence left unfinished.

Benches were repaired. Tools hung where tools belonged. Juni wrote a shared manual in plain words—no locked drawers, no secret only one person could keep. Orin taught without standing in front of the knowledge like a gate. Tomas posted schedules. Lark demonstrated safe soldering and, somehow, only bragged a little.

Juni, Tomas, Lark, and Vesper walked home under trees that glowed softly at dusk. The forest ticked in a musical steady way. Sap and rain-clean air mixed until the path smelled like starting over.

“Always?” Vesper asked, soft and clear.

Juni looked at her friends, then at the fox, then at the living gears in the bark.

“Always,” she said. “The Clockwork Forest isn’t just a place. It’s a promise—that we keep time best when we keep it together.”

They walked on, and behind them the Heart kept beating: tick… tock… tick… tock… as sure as friendship, and as careful as a well-made key.
`.trim();

const LUNA_ENDING = `

## Chapter 14: The Night Without Shadows

The vault’s hush pressed close, like a blanket pulled too high.

Nox’s voice floated, gentle and wrong. “If you cannot see, you cannot be afraid.”

Luna’s chest remembered the dark room. Panic rose like cold water. Auralume’s glow dimmed, strained from holding the sky-ocean steady. Floating constellation fragments slept around them like paper cutouts of light.

Luna squeezed Tía Sera’s star-button until it warmed her palm.

“I’m scared,” she said out loud—not as a confession of weakness, but as a stitch. “And I can still look.”

Auralume’s song trembled. “Then sing your seeing.”

Far below, in a bedroom that smelled like clean sheets, Marisol stood in the doorway and hummed an old family lullaby—the one Tía Sera used to stitch into nights that felt too big. The song crossed worlds like a rope made of gold thread.

Luna sang with it. Soft at first. Then braver. The star-button clicked against her fingers like a tiny fastening. Ribbons of light threaded the vault. Constellations remembered themselves—not by force, but by name and story and the courage of looking.

Nox did not explode. He did not roar. He simply grew smaller, less a ruler of the sky and more a passing dusk-shadow that would always exist but no longer decide what the night was allowed to mean.

“You’re not keeping them safe,” Luna whispered as the last lights woke. “You’re keeping them silent.”

Nox’s outline thinned into ordinary evening. “Silence felt like mercy,” he said, almost kindly.

“Mercy needs stars,” Luna answered. “And people who can say they’re scared without disappearing.”

Auralume brightened. The vault unfolded. The sky returned with soft clicks, like buttons fastening a dark-blue cloth.

## Chapter 15: A Sky Rebuttoned

They rode the cloud-harbor home under a sky that looked whole again.

Auralume was not pinned into one constellation. They swam free—a living path, patterned with renewed light. Luna held the star-button and felt it settle, no longer a tool for panic, just a small solid piece of home.

On the rooftop, Marisol wrapped a blanket around both of them. Together they named one fear, one wonder, and one star-story. The dark was still there. It felt like a blanket now, not a hole.

“Goodnight, dark,” Luna whispered.

From high above, Auralume’s distant song answered like a slow heartbeat. “Goodnight, little moon. Keep your stitches.”

Luna slept with the window open to steady stars. In the morning the button sat on her bedside table, ordinary and magical at once—proof that night could be sailed, and that courage was sometimes just looking while you were still afraid.
`.trim();

const JOBS = [
  { id: 723, title: "The Clockwork Forest", ending: CLOCKWORK_ENDING, marker: "## Chapter 14: Winding the Heart Together" },
  { id: 724, title: "Luna Ortiz and the Unbuttoning Stars", ending: LUNA_ENDING, marker: "## Chapter 14: The Night Without Shadows" },
];

async function main() {
  for (const job of JOBS) {
    const [d] = await db.select().from(draftEbooks).where(eq(draftEbooks.id, job.id));
    if (!d) {
      console.log(`#${job.id} missing`);
      continue;
    }
    let content = d.content || "";
    if (content.includes(job.marker)) {
      console.log(`#${job.id} ${job.title} — ending already present, skip`);
      continue;
    }
    // Soft-close the cliffhanger paragraph break before appending
    content = content.trimEnd() + "\n\n" + job.ending + "\n";
    await db.update(draftEbooks).set({ content }).where(eq(draftEbooks.id, job.id));
    const words = content.split(/\s+/).filter(Boolean).length;
    console.log(`#${job.id} ${job.title} — appended closing chapters, words~${words}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
