/**
 * Strip WRITING_BRIEF / PROD_SYNC / TITLE_REPAIR junk from adult pack listings.
 *   npx tsx script/_tmp-fix-adult-listing-descs.ts
 */
import fs from "fs";
import path from "path";

const root = path.join(process.cwd(), "tmp", "kdp-upload-now");

const CLEAN: Record<string, string> = {
  "05-the-neighbor-s-lie":
    "A domestic thriller about the perfect neighbor who knows too much. On a quiet street, a mother's ordinary life starts to tilt—polite conversations that don't add up, a garage that shouldn't feel like a threat, and a block party where every smile might be a performance. Tight, mounting dread for readers who love suburban suspense.",
  "06-the-last-upload":
    "A lit-adjacent sci-fi thriller where parasocial fandom becomes a prison. When a final stream countdown traps players inside a game that won't let them log out, fame, memory, and identity collide—and the upload may have been intentional. Fast, neon-edged, and unsettling.",
  "07-readathon-rivals-on-paper-street":
    "Enemies-to-lovers bookshop romance with community heart. Two rival bookstore owners share a wall, a noisy readathon rivalry, and one midnight release that changes everything. Charming, witty, and made for readers who love BookTok shop romcoms.",
  "12-the-house-on-briar-lane":
    "A paranormal-leaning romance about home, healing, and second chances. Renovating a house on Briar Lane means facing an ex, unfinished conversations, and a gentle haunting that won't stay painted over. Cozy, humorous, and emotionally honest.",
  "14-love-in-extra-innings":
    "Sports romance with forgiveness, second chances, and late-inning heat. A fierce catcher and a coach with something to prove must rebuild trust under stadium lights—banter-forward, sunny, and full of championship stakes on and off the field.",
  "22-secrets-of-hollowmere-hall":
    "Gothic horror where the house remembers every sin. An archivist enters Hollowmere Hall and finds journals that predict the present—and a choice to burn or preserve what the manor refuses to forget. Atmospheric, literary, and slow-burn dread.",
  "27-afterlight-the-astronaut-who-brought-back-the-missin":
    "Existential sci-fi about memory, grief, and cosmic isolation. An astronaut returns to a sky that has gone wrong—and must decide what love means when the universe forgets. Contemplative, awe-struck, and emotionally grounded.",
  "31-the-midnight-librarian":
    "A whimsical fantasy mystery for readers who love books about books. When a final chapter goes missing after hours, a dry-witted librarian and a charming thief chase stories through the stacks—and discover that choosing an ending can save more than a book.",
  "32-the-ember-bond":
    "A dragon-rider academy romance where forbidden magic and political intrigue collide. Scholarship rider Mira and rival heir Kael are bound by ember magic the court wants controlled—slow-burn romantasy with class stakes, found family, and a choice between dragon and dynasty.",
};

function stripJunk(s: string): string {
  return s
    .replace(/---WRITING_BRIEF_START---[\s\S]*?---WRITING_BRIEF_END---/g, "")
    .replace(/---TITLE_REPAIR---[\s\S]*?---END_TITLE_REPAIR---/g, "")
    .replace(/---COVER_DEFERRED---[\s\S]*?---END_COVER_DEFERRED---/g, "")
    .replace(/---PROD_SYNC---[\s\S]*?(?=---|\$)/g, "")
    .replace(/---END_PROD_SYNC---/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function replaceDescription(listing: string, desc: string): string {
  return listing.replace(
    /DESCRIPTION:\r?\n[\s\S]*?\r?\nCATEGORIES:/,
    `DESCRIPTION:\n${desc}\n\nCATEGORIES:`,
  );
}

let fixed = 0;
for (const [folder, desc] of Object.entries(CLEAN)) {
  const dir = path.join(root, folder);
  const listingPath = path.join(dir, "kdp-listing.txt");
  const onlyPath = path.join(dir, "DESCRIPTION-ONLY.txt");
  if (!fs.existsSync(listingPath)) {
    console.log("missing", folder);
    continue;
  }
  let listing = fs.readFileSync(listingPath, "utf8");
  listing = replaceDescription(listing, desc);
  fs.writeFileSync(listingPath, listing, "utf8");
  fs.writeFileSync(onlyPath, desc, "utf8");
  console.log("fixed", folder, stripJunk(desc).slice(0, 60) + "…");
  fixed++;
}
console.log(`Fixed ${fixed}`);
