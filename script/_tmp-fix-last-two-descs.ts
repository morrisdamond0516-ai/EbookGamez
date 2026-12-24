import fs from "fs";
import path from "path";

const fixes: Record<string, string> = {
  "24-static-in-the-deadband-the-briar-hollow-dossier":
    "A haunted-frequency horror dossier from Briar Hollow. When static on the deadband starts answering back, buried town secrets surface through tapes, transcripts, and voices that should not still be transmitting. Atmospheric, eerie, and built for readers who love found-footage dread in prose.",
  "38-branchpoint-reverie-a-multiverse-of-choice-driven-re":
    "A multiverse sci-fi novel about choice, consequence, and the lives that fork from a single decision. Branchpoint Reverie follows paths that could have been—and the cost of trying to hold every possible self at once. Mind-bending, emotional, and high-concept.",
};

const root = path.join(process.cwd(), "tmp", "kdp-upload-now");
for (const [folder, desc] of Object.entries(fixes)) {
  const listingPath = path.join(root, folder, "kdp-listing.txt");
  let listing = fs.readFileSync(listingPath, "utf8");
  listing = listing.replace(
    /DESCRIPTION:\r?\n[\s\S]*?\r?\nCATEGORIES:/,
    `DESCRIPTION:\n${desc}\n\nCATEGORIES:`,
  );
  fs.writeFileSync(listingPath, listing, "utf8");
  fs.writeFileSync(path.join(root, folder, "DESCRIPTION-ONLY.txt"), desc, "utf8");
  console.log("fixed", folder);
}
