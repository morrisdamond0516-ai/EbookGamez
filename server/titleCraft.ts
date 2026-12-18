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

/**
 * Extracts distinctive motif nouns and character names from previously tried
 * titles (e.g. "jo", "star", "softest", "hands") so subsequent regenerations
 * can explicitly avoid recycling the same character or central object.
 */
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
    "1. CLARITY WITH A TWIST (HIGH-CONCEPT HOOK): Never write a plain, static description of an object or scene. Combine two unexpected ideas, a playful contradiction, a vivid character in a surprising predicament, or an irresistible 'Wait — what happens in THAT book?' hook.",
    "2. PASS THE GREETING-CARD TEST: If a title could sit on a $2 holiday greeting card or a scented candle label (e.g., 'Christmas Bells at Our Door', 'A Ribbon for the Little Tree', 'Snow on the Gingerbread Roof', 'A Jingle in Ada's Hands'), THROW IT AWAY. Every title must feel like an original, standout published book.",
    "3. PASS THE READ-ALOUD / SHOUT TEST: Say every title out loud. It must have genuine rhythm, musicality, wit, or punchline snap so a reader remembers it an hour later.",
    "4. NATURAL, COMPLETE ENGLISH: Must make immediate, effortless sense BEFORE opening the book. Never output choppy fragments, missing-comma mashups, or broken phrases.",
    "5. ZERO CLICHÉS OR SPOILERS: Reject generic seasonal labels ('A Christmas Story', 'The Magic of...'), tired templates ('The [Job]'s Secret', 'Echoes of...'), and plot/lesson spoilers ('Jo Learns to Share').",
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
  opts?: { genre?: string | null; audienceProfile?: ChildAudienceProfile | null },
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
        content: `You are a famously tough, award-winning publishing house title director reviewing candidate book titles. Most AI-generated titles are too safe, sleepy, or generic — your job is to REJECT bland titles and pass ONLY truly original, unforgettable, bookstore-stopping titles.

Apply the GREETING-CARD TEST first:
- If a title sounds like a $2 holiday greeting card, a candle label, or a plain household decoration (for example: "Christmas Bells at Our Door", "A Ribbon for the Little Tree", "A Jingle in Ada's Hands", "Snow on the Gingerbread Roof"), score originalityAndTwist <= 5 and REJECT IT.
- A GREAT title has clarity WITH A TWIST: a surprising contrast, playful humor, vivid magical/imaginative image, intriguing mystery, or unforgettable character hook that makes a reader smile or ask "Wait — what happens in THAT book?" (benchmark energy: "The Night Santa Lost His Glasses", "Captain Whiskers and the Pirate Moon", "Dragons Love Tacos", "The Secret Library Under the Stairs", "When the Stars Go Dark", "The Midnight Librarian").

Score EACH candidate from 1 to 10 on four criteria:
- senseAndGrammar: Natural, grammatical English that makes immediate sense BEFORE opening the book. (<= 5 for choppy fragments or awkward phrasing.)
- poeticCraft: Genuine rhythm, musicality, wit, or vivid phrasing that sounds irresistible spoken aloud (passes the Read-Aloud / Shout Test).
- originalityAndTwist: Fresh high-concept hook, delightful twist, surprise, imagination, or emotional intrigue that stands out on a bookstore table. (<= 5 for safe, sleepy, literal, or greeting-card phrases.)
- genreAndCoverFit: Immediately signals the ${genre} genre and ${audienceLabel} appeal and inspires a striking book cover.

Pass/Reject rule:
- Set verdict to "pass" ONLY if senseAndGrammar >= 8, poeticCraft >= 8, originalityAndTwist >= 8, genreAndCoverFit >= 7, and average >= 8.2.
- Otherwise set verdict to "reject" with one sharp, specific sentence explaining how to make it far more original and alive.

Return ONLY valid JSON:
{"reviews":[{"title":"exact candidate title","senseAndGrammar":1-10,"poeticCraft":1-10,"originalityAndTwist":1-10,"genreAndCoverFit":1-10,"verdict":"pass"|"reject","reason":"one concise editorial sentence"}]}`,
      },
      {
        role: "user",
        content: `GENRE: ${genre}\nAUDIENCE: ${audienceLabel}\n\nBOOK CONCEPT / OUTLINE:\n${bookContext.slice(0, 3500)}\n\nCANDIDATE TITLES TO REVIEW:\n${candidateList}`,
      },
    ],
    max_completion_tokens: 2200,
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
    const senseAndGrammar = clampScore(item?.senseAndGrammar);
    const poeticCraft = clampScore(item?.poeticCraft);
    const originalityAndTwist = clampScore(item?.originalityAndTwist);
    const genreAndCoverFit = clampScore(item?.genreAndCoverFit);
    const average = Number(
      ((senseAndGrammar + poeticCraft + originalityAndTwist + genreAndCoverFit) / 4).toFixed(2),
    );
    const rawVerdict = String(item?.verdict || "").toLowerCase() === "pass" ? "pass" : "reject";
    const passesThresholds =
      rawVerdict === "pass" &&
      senseAndGrammar >= 8 &&
      poeticCraft >= 8 &&
      originalityAndTwist >= 8 &&
      genreAndCoverFit >= 7 &&
      average >= 8.2;

    results.set(key, {
      senseAndGrammar,
      poeticCraft,
      originalityAndTwist,
      genreAndCoverFit,
      average,
      verdict: passesThresholds ? "pass" : "reject",
      reason:
        String(item?.reason || "").trim() ||
        (passesThresholds ? "Strong original editorial fit." : "Too generic or below editorial title quality bar."),
    });
  }

  return results;
}
