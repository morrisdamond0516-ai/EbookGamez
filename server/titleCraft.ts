import type OpenAI from "openai";
import type { ChildAudienceProfile } from "@shared/childrensBookProfiles";

export type TitleDeterministicCheck = {
  ok: boolean;
  reasons: string[];
};

export type TitleCraftScores = {
  senseAndGrammar: number;
  poeticCraft: number;
  originalityAndTwist: number;
  genreAndCoverFit: number;
  readerClarity: number;
  specificity: number;
  toneFit: number;
  sayability: number;
  coverFit: number;
  restraint: number;
  beauty: number;
  wordMeaning: number;
  average: number;
  verdict: "pass" | "reject";
  reason: string;
};

export type ScoredTitleCandidate = {
  title: string;
  anchors: string[];
  why: string;
  coverage: number;
  deterministic: TitleDeterministicCheck;
  craft: TitleCraftScores | null;
};

const NONFICTION_GENRE_RE =
  /non-?fiction|self-?help|health|wellness|business|finance|education|learning|textbook|guide|cookbook|history|biography|memoir|parenting|science|technology|psychology|productivity|career|workbook|activity|journal|coloring|art book|photography/i;

const GENERIC_CLICHE_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /^(?:a|the)\s+(?:christmas|holiday|winter|summer|autumn|spring|bedtime|toddler|children'?s)\s+story$/i,
    reason: "Generic seasonal/format label rather than a real book title",
  },
  {
    re: /^the\s+magic\s+of\s+/i,
    reason: "Overused cliché pattern ('The Magic of ...')",
  },
  {
    re: /^(?:echoes|whispers|shadows|secrets|chronicles|tales)\s+of\s+the\s+/i,
    reason: "Overused generic fantasy/fiction template",
  },
  {
    re: /^the\s+(?:last|forgotten|hidden|secret|softest|littlest)\s+\w+$/i,
    reason: "Overused or overly plain two-word generic template",
  },
  {
    re: /\b(?:learns?\s+to\s+|finds?\s+(?:his|her|their)\s+|goes\s+here$)/i,
    reason: "Gives away the plot or lesson instead of inviting wonder",
  },
  {
    re: /^the\s+[a-z]+'s\s+(?:promise|secret|heart|daughter|wife|vow)$/i,
    reason: "Overused crowded bestseller template ('The [Role]'s Secret/Promise/Daughter')",
  },
  // Greeting-card / candle-label / static-decor wallpaper patterns
  {
    re: /\b(?:at\s+our\s+door|in\s+[a-z]+['’]s\s+hands|for\s+the\s+little\s+\w+)$/i,
    reason: "Sounds like a static greeting-card phrase rather than an original, high-concept book title",
  },
  {
    re: /^(?:red|green|golden|silver|white|blue)\s+\w+,\s+(?:red|green|golden|silver|white|blue)\s+\w+$/i,
    reason: "Reads like a color/decor list instead of a story-driven book title",
  },
];

const TITLE_STOP_WORDS = new Set([
  "a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "is", "it",
  "my", "of", "on", "or", "our", "so", "the", "to", "up", "us", "we", "with",
  "your", "you", "all", "are", "be", "but", "can", "do", "her", "his", "how",
  "its", "little", "new", "no", "not", "one", "out", "over", "she", "he",
  "that", "their", "them", "then", "there", "these", "they", "this", "through",
  "under", "was", "what", "when", "where", "who", "why", "will", "would",
  // Broad seasonal/subject anchors that are allowed to recur if the user asked for that subject
  "christmas", "holiday", "winter", "summer", "spring", "autumn", "fall",
  "halloween", "valentine", "easter", "thanksgiving", "love", "night", "day",
  "story", "book", "guide",
]);

const UNGRACEFUL_TITLE_INVENTORY = new Set([
  "plaster", "drywall", "sheetrock", "grout", "caulk", "insulation",
  "linoleum", "plywood", "rebar", "spackle", "mortar",
]);

const TITLE_WORD_TRUTH_MIN_BOOK_CHARS = 200;

const TITLE_WORD_TRUTH_SKIP = new Set([
  ...TITLE_STOP_WORDS,
  "have", "has", "had", "did", "does", "been", "were", "am", "being",
  "whose", "whom", "about", "after", "before", "again", "once", "here",
  "very", "just", "than", "too", "also", "only", "own", "same", "such",
  "both", "each", "few", "more", "most", "other", "some", "any", "every",
  "dont", "doesnt", "cant", "wont", "isnt", "arent",
]);

/**
 * Faithful synonym groups for title craft. A title may use a more poetic
 * member of a group when another member actually appears in the book.
 * Groups stay tight so a synonym cannot invent a different story.
 */
const TITLE_SYNONYM_GROUPS: string[][] = [
  ["forest", "woods", "woodland", "grove"],
  ["tree", "trees"],
  ["library", "archive"],
  ["librarian", "keeper"],
  ["ending", "endings", "finale", "close"],
  ["letter", "letters", "note", "notes", "epistle", "epistles"],
  ["house", "home", "dwelling"],
  ["wall", "walls"],
  ["moon", "lunar"],
  ["night", "midnight", "nightfall"],
  ["cat", "cats", "feline", "felines"],
  ["fox", "vixen"],
  ["gear", "gears", "cog", "cogs", "clockwork"],
  ["engine", "motor", "machinery"],
  ["pirate", "pirates", "buccaneer", "buccaneers"],
  ["bathtub", "tub"],
  ["ghost", "spirit", "haunt", "haunting"],
  ["love", "romance", "beloved"],
  ["stolen", "theft", "thief"],
  ["lost", "missing"],
  ["hidden", "secret", "concealed"],
  ["star", "stars", "starlight", "starward"],
  ["book", "books", "tome", "tomes", "volume", "volumes"],
  ["child", "children", "kid", "kids"],
  ["ship", "vessel", "boat"],
  ["sea", "ocean"],
  ["heart", "core"],
  ["repair", "mend", "restore", "restoration"],
  ["renovation", "remodel", "repair"],
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function titleWordVariants(word: string): string[] {
  const variants = new Set<string>([word]);
  if (word.endsWith("ies") && word.length > 4) variants.add(`${word.slice(0, -3)}y`);
  if (word.endsWith("es") && word.length > 4) variants.add(word.slice(0, -2));
  if (word.endsWith("s") && word.length > 3) variants.add(word.slice(0, -1));
  variants.add(`${word}s`);
  variants.add(`${word}es`);
  return [...variants].filter((item) => item.length >= 3);
}

export function bookContainsTitleWord(bookText: string, word: string): boolean {
  const haystack = (bookText || "").toLowerCase();
  const needle = (word || "").toLowerCase().trim();
  if (!haystack || !needle) return false;
  return titleWordVariants(needle).some((variant) =>
    new RegExp(`\\b${escapeRegExp(variant)}\\b`, "i").test(haystack),
  );
}

export function titleWordSynonyms(word: string): string[] {
  const needle = (word || "").toLowerCase().trim();
  if (!needle) return [];
  const variants = new Set(titleWordVariants(needle));
  for (const group of TITLE_SYNONYM_GROUPS) {
    if (group.some((item) => variants.has(item) || titleWordVariants(item).includes(needle))) {
      return [...new Set(group.flatMap((item) => titleWordVariants(item)))];
    }
  }
  return [...variants];
}

export function bookContainsTitleWordOrSynonym(bookText: string, word: string): boolean {
  if (bookContainsTitleWord(bookText, word)) return true;
  return titleWordSynonyms(word).some((synonym) => bookContainsTitleWord(bookText, synonym));
}

export function findBookSupportForTitleWord(bookText: string, word: string): string | null {
  if (bookContainsTitleWord(bookText, word)) return word;
  return titleWordSynonyms(word).find((synonym) => bookContainsTitleWord(bookText, synonym)) || null;
}

/**
 * Distinctive title words must live in this book, either as the same word
 * or as a faithful synonym that keeps the book's meaning.
 * A coined or borrowed object with no support in the manuscript is not allowed.
 */
export function findTitleWordsMissingFromBook(title: string, bookText: string): string[] {
  const book = (bookText || "").trim();
  if (book.length < TITLE_WORD_TRUTH_MIN_BOOK_CHARS) return [];
  const cleaned = (title || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s]/g, " ");
  const words = cleaned
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !TITLE_WORD_TRUTH_SKIP.has(word));
  return [...new Set(words)].filter((word) => !bookContainsTitleWordOrSynonym(book, word));
}

export function findUngracefulTitleInventoryWords(title: string): string[] {
  return extractDistinctiveTitleWords([title]).filter((word) => UNGRACEFUL_TITLE_INVENTORY.has(word));
}

/**
 * Extracts distinctive motif nouns and character names from previously tried
 * titles (e.g. "jo", "star", "softest", "hands") so subsequent regenerations
 * can explicitly avoid recycling the same character or central object.
 */
const TITLE_HOOK_SKIP = new Set([
  "chapter", "chapters", "about", "book", "story", "novel", "guide", "part",
  "introduction", "contents", "copyright", "published", "ebookgamez",
]);

/** Distinctive names and recurring book words the titler can use as unique hooks. */
export function extractTitleHooksFromBook(bookText: string, limit = 12): string[] {
  const text = bookText || "";
  const counts = new Map<string, number>();
  const proper = text.match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2}\b/g) || [];
  for (const phrase of proper) {
    const key = phrase.trim();
    if (TITLE_HOOK_SKIP.has(key.toLowerCase())) continue;
    counts.set(key, (counts.get(key) || 0) + 2);
  }
  const words = text.toLowerCase().match(/\b[a-z]{5,}\b/g) || [];
  for (const word of words) {
    if (TITLE_STOP_WORDS.has(word) || TITLE_HOOK_SKIP.has(word)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([hook]) => hook);
}

export function buildTitleSearchRoundBrief(opts: {
  round: number;
  hooks: string[];
  collidingTitles: string[];
}): string {
  const hooks = opts.hooks.length > 0 ? opts.hooks.join(", ") : "the book's own names, places, and central objects";
  const collisions = opts.collidingTitles.length > 0
    ? opts.collidingTitles.slice(-8).join(" | ")
    : "none yet";
  const strategy =
    opts.round <= 1
      ? "Write short bookstore titles a stranger can repeat. Signal the genre and the promise. Lift a concrete image or phrase from the book. Make each title unlike other books in this category."
      : opts.round === 2
        ? "Enhance the near-misses. Keep the genre clear, add this book's unique hook, swap stock words for true beautiful words, and drop caption language."
        : opts.round === 3
          ? `Build titles around a distinctive name, place, or object from this book: ${hooks}.`
          : opts.round === 4
            ? "Use a short memorable main title plus a clear subtitle after a colon. The subtitle should name the promise, audience, or approach."
            : opts.round === 5
              ? "Abandon every colliding phrase. Make a fresh combination of true book words that no catalog title already owns."
              : "Last pass: one unforgettable published-book title with cadence a reader can repeat, plus a subtitle if the main title alone cannot carry the promise.";
  return [
    `ROUND STRATEGY: ${strategy}`,
    `BOOK HOOKS YOU MAY USE: ${hooks}`,
    `PUBLISHED TITLES TO AVOID, INCLUDING CLOSE VARIANTS: ${collisions}`,
    "A passing title is short, easy to say, true to this book, specific to this book, and original in the catalogs.",
  ].join("\n");
}

export function extractDistinctiveTitleWords(titles: string[]): string[] {
  const seen = new Set<string>();
  for (const raw of titles) {
    const cleaned = (raw || "")
      .toLowerCase()
      .replace(/['’]s\b/g, "")
      .replace(/[^a-z0-9\s]/g, " ");
    for (const token of cleaned.split(/\s+/)) {
      if (token.length >= 2 && !TITLE_STOP_WORDS.has(token)) {
        seen.add(token);
      }
    }
  }
  return [...seen];
}

export function titleReusesForbiddenWord(title: string, forbiddenWords: string[]): string | null {
  if (forbiddenWords.length === 0) return null;
  const words = new Set(extractDistinctiveTitleWords([title]));
  for (const bad of forbiddenWords) {
    const normalized = bad.toLowerCase().trim();
    if (!normalized) continue;
    if (words.has(normalized)) return normalized;
    if (words.has(`${normalized}s`) || (normalized.endsWith("s") && words.has(normalized.slice(0, -1)))) {
      return normalized;
    }
  }
  return null;
}

/**
 * Audience-specific title craft guidance focused on HIGH-CONCEPT ORIGINALITY,
 * IMAGINATION, TWIST, VOICE, AND UNFORGETTABLE SOUND — never bland greeting cards.
 */
export function buildAudienceTitleGuidance(
  genre: string,
  audienceProfile?: ChildAudienceProfile | null,
): string {
  const isNonfiction = NONFICTION_GENRE_RE.test(genre || "");

  if (audienceProfile) {
    switch (audienceProfile.id) {
      case "toddler-2-3":
      case "preschool-3-5":
        return [
          `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Picture Book):`,
          "- Great toddler and preschool titles are JOYFUL, PLAYFUL, IMAGINATIVE, AND MEMORABLE — they pass the 'Shout Test' (a child or parent smiles and remembers it immediately).",
          "- Think of the playful magic, contrast, humor, and irresistible rhythm of iconic picture books like 'Dragons Love Tacos', 'Bear Snores On', 'Click, Clack, Moo', 'Don't Push the Button!', 'The Night Santa Lost His Glasses', or 'Captain Whiskers and the Pirate Moon' (match that level of delight, twist, and originality — NEVER copy those titles).",
          "- Pair unexpected elements, give a lovable animal or character a funny or magical predicament, or spark instant curiosity and wonder.",
          "- STRICTLY FORBIDDEN: Sleepy Hallmark greeting-card wallpaper or plain household-object labels (NEVER write bland titles like 'Christmas Bells at Our Door', 'A Ribbon for the Little Tree', 'A Jingle in Ada's Hands', or 'Snow on the Gingerbread Roof').",
          "- STRICTLY FORBIDDEN: Choppy baby-talk fragments ('My Turn Star', 'You Hold I Hang') and didactic spoilers ('Jo Learns to Share').",
        ].join("\n");

      case "early-reader-5-7":
        return [
          `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Early Reader):`,
          "- High-concept, playful, mischievous, or wondrous — combining an unforgettable character, funny twist, or magical mystery with snappy read-aloud rhythm.",
          "- Must pass the 'Shout Test': a kid browsing a shelf immediately smiles and asks 'What happens in THAT book?'",
          "- Reject flat descriptions, greeting-card phrasing, and 'Learns to...' moralizing.",
        ].join("\n");

      case "middle-grade-8-12":
        return [
          `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Middle Grade):`,
          "- Bold, imaginative, high-concept, and intriguing — think 'The Secret Library Under the Stairs', 'Captain Whiskers and the Pirate Moon', or 'Luna Ortiz and the Unbuttoning Stars' (style benchmark only, never copy).",
          "- Promise an unforgettable world, clever mystery, or magical twist in 3–7 punchy words.",
        ].join("\n");

      case "young-adult-13-18":
        return [
          `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Young Adult):`,
          "- Electric, lyrical, emotionally sharp, with an unexpected image, poetic contrast, or undeniable hook.",
          "- Never generic romance/fantasy wallpaper ('Echoes of...', 'A Snowy Wish'); make it unforgettable on a bookstore table.",
        ].join("\n");

      case "adult-18-plus":
        return isNonfiction
          ? [
              `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Adult Nonfiction):`,
              "- Tight high-concept main title with an unexpected hook or memorable metaphor, plus an optional crisp, value-packed subtitle only when it sharpens the promise.",
              "- Avoid dry generic labels ('A Guide to...', 'Everything About...').",
            ].join("\n")
          : [
              `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Adult Fiction):`,
              "- Scintillating, high-concept, and original: sharp contrast, haunting or witty imagery, undeniable tension, and effortless spoken cadence.",
              "- Reject tired bestseller clones ('The [Job]'s Secret', 'The Forgotten...', 'Shadows of...') and flat plot summaries.",
            ].join("\n");
    }
  }

  if (isNonfiction) {
    return [
      `GENRE TITLE CRAFT (${genre} — Nonfiction):`,
      "- Combine a fresh, memorable high-concept main title with a clear, compelling reader promise.",
      "- Avoid generic 'Guide to...' or bland descriptive labels.",
    ].join("\n");
  }

  return [
    `GENRE TITLE CRAFT (${genre || "Fiction"}):`,
    "- Create a high-concept, original, bookstore-stopping title with clarity PLUS a twist — pairing vivid imagery, contrast, intrigue, or wit with effortless spoken rhythm.",
    "- Reject sleepy, generic, or predictable titles that sound like greeting cards or stock templates.",
  ].join("\n");
}

/**
 * Publishing-grade book title craft prompt guide used across both AI Research
 * and Title Regeneration.
 */
export function buildTitleCraftPromptGuide(
  genre: string,
  audienceProfile?: ChildAudienceProfile | null,
): string {
  return [
    "PUBLISHING TITLE CRAFT STANDARDS (strictly enforced by our editorial gate):",
    "A great title is a label for a reader who has not opened the book. It is not a punchline, a sitcom caption, or a clever joke that hides the book.",
    "1. READER CLARITY: A stranger must be able to tell the genre and the promise before reading. Signal what kind of book this is.",
    "2. SPECIFIC TO THIS BOOK: The title should belong only to this story. If it could sit on dozens of other books, throw it away.",
    "3. TONE MATCH: Playful for children, romantic for romance, tense for thriller. Do not title a romance like a comedy sketch or a children's adventure like a riddle.",
    "4. SHORT, CLEAR, EASY TO SAY: Prefer a short published-book title a reader can remember and ask for. Natural complete English only.",
    "5. COVER FIT: The title and cover should promise the same book.",
    "6. RESTRAINT: Do not try so hard to be clever that the title stops sounding like a real published book. Reject puns, caption jokes, and one-gag lines such as 'Kiss Me Before the Paint Peels' or 'Someone Tell the Ghost We Broke Up'.",
    "7. PASS THE GREETING-CARD TEST: If a title could sit on a $2 holiday greeting card or a scented candle label, THROW IT AWAY.",
    "8. ZERO CLICHÉS OR SPOILERS: Reject generic seasonal labels, tired templates, and plot or lesson spoilers.",
    "9. BEAUTY, GRACE, ELEGANCE, AND MEANING: A title is made of words. Each word must earn its place by sound, sense, and feeling. Prefer words a reader would be glad to say aloud. 'The Midnight Librarian' works because midnight and librarian are beautiful, specific, true, and meaningful together.",
    "10. WORD TRUTH: Read the book. Use only distinctive words that actually belong to THIS manuscript. If the book does not contain a distinctive object, animal, material, machine part, or place, do not invent it for the title.",
    "11. WORD FITNESS: Even if a word appears in the book, it may be the wrong word for a title. Construction materials, machine parts, and household inventory such as plaster, gears, engine, wiring, or bathtub are rarely graceful title words. Choose the meaningful, elegant word the book is really about.",
    "12. WORD CHOICE REASON: Know why each distinctive word belongs: it is true to the book, it fits this kind of book, and it is beautiful enough to stand on a cover.",
    "13. POETIC SYNONYMS: You may use a true synonym of a word or idea already in the book when the synonym keeps the same meaning and gives the title a more poetic sound. If the book has a forest, woods or woodland may serve. If the book has an archive, library may serve. Do not use a synonym that changes the story, and do not invent a new object.",
    "14. ORIGINALITY: The title must not be the same as, or confusingly close to, a published book. Prefer a distinctive combination or a unique name from this book over a familiar genre phrase.",
    "15. MAIN TITLE AND SUBTITLE: Keep the main title short and memorable. If the promise needs more clarity, add a specific subtitle after a colon. The main title hooks; the subtitle tells the promise, audience, or approach.",
    "16. LIFT FROM THE BOOK: Many strong titles come from a line, image, or phrase already in the manuscript. Prefer a phrase a stranger can understand before reading. Do not use an insider line that only makes sense after the last chapter.",
    "17. CONCRETE IMAGE: Prefer a vivid object, place, person, or action over an abstract theme. Specific beats vague: a named house, letter, algorithm, or midnight library is stronger than a general feeling.",
    "18. CADENCE AND MEMORY: The title should be easy to say, spell, and repeat the next day. Rhythm, a clean contrast, or a memorable image helps. Do not force a pun or joke.",
    "19. ENHANCE, DO NOT DECORATE: If a candidate is close, strengthen it by adding the book's unique hook, swapping a stock word for a true beautiful word, or adding a clear subtitle. Do not pile on extra adjectives.",
    "20. GENRE SHAPE: Romance can use a warm place, season, or relationship object. Thriller can be short and tense. Mystery can promise a puzzle. Children's titles can be playful and clear. Match the shelf the reader is browsing.",
    "",
    buildAudienceTitleGuidance(genre, audienceProfile),
  ].join("\n");
}

/**
 * Fast, deterministic sanity filter to catch obviously broken, nonsensical,
 * cliché, or greeting-card wallpaper titles before they ever reach the user.
 */
export function evaluateTitleDeterministically(
  rawTitle: string,
  opts?: { genre?: string | null; audienceProfile?: ChildAudienceProfile | null; bookText?: string | null },
): TitleDeterministicCheck {
  const reasons: string[] = [];
  const title = (rawTitle || "").trim();

  if (!title || title.length < 4) {
    reasons.push("Title is too short");
    return { ok: false, reasons };
  }

  if (/[*_#`~[\]{}|<>]/.test(title)) {
    reasons.push("Title contains stray markdown or formatting symbols");
  }

  const words = title.split(/\s+/).filter(Boolean);
  const isNonfiction = NONFICTION_GENRE_RE.test(opts?.genre || "");
  const hasColonSubtitle = title.includes(":");

  if (words.length > (isNonfiction || hasColonSubtitle ? 12 : 8)) {
    reasons.push(`Title is too long for a clean cover (${words.length} words)`);
  }

  if (words.length === 1 && opts?.audienceProfile?.format === "picture-book") {
    reasons.push("Single-word title is too bare for a picture book");
  }

  for (const { re, reason } of GENERIC_CLICHE_PATTERNS) {
    if (re.test(title)) {
      reasons.push(reason);
    }
  }

  // Catch missing-punctuation choppy command/clause mashups
  if (!/[,:;\-—–?!]/.test(title)) {
    if (/\b(?:you|i|we)\s+[a-z]+\s+(?:i|you|we)\s+[a-z]+/i.test(title)) {
      reasons.push("Choppy unpunctuated clause mashup");
    }
    if (/^(?:one|two|little|big|soft)\s+\w+(?:\s+\w+)?\s+(?:one|two|little|big|soft)\s+\w+/i.test(title)) {
      reasons.push("Missing punctuation between parallel phrases");
    }
    if (/^(?:up\s+down|in\s+out|here\s+there|my\s+turn)\s+[a-z]/i.test(title)) {
      reasons.push("Ungrammatical or choppy phrase without natural syntax");
    }
  }

  if (/^my\s+turn\s+[a-z]+$/i.test(title)) {
    reasons.push("Awkward, ungrammatical phrase");
  }

  if (opts?.bookText) {
    const missing = findTitleWordsMissingFromBook(title, opts.bookText);
    if (missing.length > 0) {
      reasons.push(`Uses word${missing.length > 1 ? "s" : ""} not found in this book, even as a synonym: ${missing.join(", ")}`);
    }
  }

  return { ok: reasons.length === 0, reasons };
}

/**
 * Fail-closed AI Editorial Title Critic.
 * Ruthlessly rejects generic, bland, greeting-card, or clunky titles and passes
 * only genuinely original, high-concept, unforgettable titles.
 */
export async function critiqueTitleCandidates(params: {
  client: OpenAI;
  model: string;
  candidates: Array<{ title: string; why?: string }>;
  genre: string;
  bookContext: string;
  audienceProfile?: ChildAudienceProfile | null;
}): Promise<Map<string, TitleCraftScores>> {
  const { client, model, candidates, genre, bookContext, audienceProfile } = params;
  const results = new Map<string, TitleCraftScores>();
  if (candidates.length === 0) return results;

  const audienceLabel = audienceProfile
    ? `${audienceProfile.label} (ages ${audienceProfile.ageRange}, ${audienceProfile.format})`
    : `General ${genre} readers`;

  const candidateList = candidates
    .map((c, idx) => `${idx + 1}. "${c.title}"${c.why ? ` — note: ${c.why}` : ""}`)
    .join("\n");

  const response = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content: `You are a tough publishing-house title director. Score titles the way a top editor, bookseller, and critic would. A witty joke is not a great title. A great title is a label a stranger can understand before opening the book.

Reject these even if they sound clever:
- Punchlines, sitcom captions, and one-gag lines ("Kiss Me Before the Paint Peels", "Someone Tell the Ghost We Broke Up", "The Moon Is No Place for a Bathtub").
- Titles that hide the genre or the book's promise.
- Titles that could belong to dozens of other books.
- Greeting-card wallpaper, clichés, spoilers, and awkward English.

A GREAT title does all of this:
1. A stranger can tell the genre and the promise before reading.
2. It could belong only to this book.
3. It matches the tone: playful for children, romantic for romance, tense for thriller.
4. It is short, clear, and easy to say.
5. It works with the cover.
6. It sounds like a real published book, not a caption trying too hard to be clever.
7. Its words have beauty, grace, elegance, and meaning. A reader should be glad to say them.
8. Every distinctive word is true to this book and fit for this kind of title.
9. A faithful synonym is welcome when it keeps the book's meaning and gives the title a more poetic sound.
Benchmarks for energy only, never to copy: "The Midnight Librarian", "The Night Santa Lost His Glasses", "Dragons Love Tacos", "The House at Pooh Corner", "Eleanor Oliphant Is Completely Fine".
"The Midnight Librarian" is the standard for word choice: midnight and librarian are true to the book, beautiful to say, and full of meaning.

Judge each distinctive word against this book:
- The word should belong to this manuscript, either as the book's own word or as a faithful synonym of a word or idea in the book.
- The word should fit this kind of book.
- The word should be worthy of a title, with beauty, grace, elegance, and meaning.
- Reject a synonym that changes the story or invents an object the book does not support.

Score EACH candidate from 1 to 10:
- readerClarity: A stranger can tell the ${genre} genre, ${audienceLabel} appeal, and the book's promise before reading.
- specificity: The title could belong only to this book.
- toneFit: The title matches the tone of this ${genre} book.
- sayability: Short, clear, natural English that is easy to say and remember.
- coverFit: The title and a likely cover would promise the same book.
- restraint: The title sounds like a published book and does not strain for a joke or caption.
- beauty: The words have beauty, grace, elegance, and meaning. They sound like a title, not a parts list.
- wordMeaning: Each distinctive word is true to this book, including faithful synonyms, fit for this kind of book, and chosen for a reason.

Also fill the legacy fields from those scores:
- senseAndGrammar = sayability
- poeticCraft = beauty
- originalityAndTwist = specificity
- genreAndCoverFit = the lower of toneFit and coverFit

Pass/Reject rule:
- Set verdict to "pass" ONLY if readerClarity >= 8, specificity >= 8, toneFit >= 8, sayability >= 8, coverFit >= 7, restraint >= 8, beauty >= 8, wordMeaning >= 8, and average >= 8.5.
- Otherwise set verdict to "reject" with one sharp sentence naming the failed test and the weak word.

Return ONLY valid JSON:
{"reviews":[{"title":"exact candidate title","readerClarity":1-10,"specificity":1-10,"toneFit":1-10,"sayability":1-10,"coverFit":1-10,"restraint":1-10,"beauty":1-10,"wordMeaning":1-10,"senseAndGrammar":1-10,"poeticCraft":1-10,"originalityAndTwist":1-10,"genreAndCoverFit":1-10,"verdict":"pass"|"reject","reason":"one concise editorial sentence naming why the words belong or fail"}]}`,
      },
      {
        role: "user",
        content: `GENRE: ${genre}\nAUDIENCE: ${audienceLabel}\n\nRead this book before scoring. Distinctive title words must be true to the manuscript, fit this kind of book, and be beautiful enough to stand on a cover.\n\nBOOK / MANUSCRIPT:\n${bookContext}\n\nCANDIDATE TITLES TO REVIEW:\n${candidateList}`,
      },
    ],
    max_completion_tokens: 3200,
    response_format: { type: "json_object" },
  });

  const raw = response.choices[0]?.message?.content?.trim() || "";
  if (!raw) {
    throw new Error("Editorial title critic returned an empty response.");
  }

  let parsed: { reviews?: any[] };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Editorial title critic returned unreadable JSON.");
  }

  if (!Array.isArray(parsed.reviews)) {
    throw new Error("Editorial title critic response did not contain a reviews array.");
  }

  const clampScore = (n: unknown): number => {
    const val = Number(n);
    if (!Number.isFinite(val)) return 0;
    return Math.max(0, Math.min(10, Math.round(val * 10) / 10));
  };

  for (const item of parsed.reviews) {
    const key = String(item?.title || "").trim().toLowerCase();
    if (!key) continue;
    const readerClarity = clampScore(item?.readerClarity ?? item?.senseAndGrammar);
    const specificity = clampScore(item?.specificity ?? item?.originalityAndTwist);
    const toneFit = clampScore(item?.toneFit ?? item?.genreAndCoverFit);
    const sayability = clampScore(item?.sayability ?? item?.poeticCraft ?? item?.senseAndGrammar);
    const coverFit = clampScore(item?.coverFit ?? item?.genreAndCoverFit);
    const restraint = clampScore(item?.restraint ?? item?.originalityAndTwist);
    const beauty = clampScore(item?.beauty ?? item?.poeticCraft);
    const wordMeaning = clampScore(item?.wordMeaning ?? item?.specificity);
    const senseAndGrammar = clampScore(item?.senseAndGrammar ?? sayability);
    const poeticCraft = clampScore(item?.poeticCraft ?? beauty);
    const originalityAndTwist = clampScore(item?.originalityAndTwist ?? specificity);
    const genreAndCoverFit = clampScore(item?.genreAndCoverFit ?? Math.min(toneFit, coverFit));
    const average = Number(
      ((readerClarity + specificity + toneFit + sayability + coverFit + restraint + beauty + wordMeaning) / 8).toFixed(2),
    );
    const rawVerdict = String(item?.verdict || "").toLowerCase() === "pass" ? "pass" : "reject";
    const passesThresholds =
      rawVerdict === "pass" &&
      readerClarity >= 8 &&
      specificity >= 8 &&
      toneFit >= 8 &&
      sayability >= 8 &&
      coverFit >= 7 &&
      restraint >= 8 &&
      beauty >= 8 &&
      wordMeaning >= 8 &&
      average >= 8.5;

    results.set(key, {
      senseAndGrammar,
      poeticCraft,
      originalityAndTwist,
      genreAndCoverFit,
      readerClarity,
      specificity,
      toneFit,
      sayability,
      coverFit,
      restraint,
      beauty,
      wordMeaning,
      average,
      verdict: passesThresholds ? "pass" : "reject",
      reason:
        String(item?.reason || "").trim() ||
        (passesThresholds ? "Strong original editorial fit." : "Too generic or below editorial title quality bar."),
    });
  }

  return results;
}
