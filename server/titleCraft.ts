import type OpenAI from "openai";
import type { ChildAudienceProfile } from "@shared/childrensBookProfiles";

export type TitleDeterministicCheck = {
  ok: boolean;
  reasons: string[];
};

export type TitleCraftScores = {
  senseAndGrammar: number;
  poeticCraft: number;
  emotionalPull: number;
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
    re: /^the\s+(?:last|forgotten|hidden|secret)\s+\w+$/i,
    reason: "Overused two-word generic template",
  },
  {
    re: /\b(?:learns?\s+to\s+|finds?\s+(?:his|her|their)\s+|goes\s+here$)/i,
    reason: "Gives away the plot or lesson instead of inviting wonder",
  },
  {
    re: /^the\s+[a-z]+'s\s+(?:promise|secret|heart|daughter|wife|vow)$/i,
    reason: "Overused crowded bestseller template ('The [Role]'s Secret/Promise/Daughter')",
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
    // Also catch simple plural/singular variants (star vs stars)
    if (words.has(`${normalized}s`) || (normalized.endsWith("s") && words.has(normalized.slice(0, -1)))) {
      return normalized;
    }
  }
  return null;
}

/**
 * Audience-specific title craft guidance.
 * Deliberately separated from story-page word limits so toddler/early-reader page
 * constraints NEVER turn a book title into choppy baby-talk.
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
          "- Remember WHO chooses and reads the title aloud: parents, grandparents, and teachers at bedtime or storytime.",
          "- Classic toddler and preschool titles are warm, lyrical, musical, and poetic — think of the cadence and tenderness of titles like 'Goodnight Moon', 'The Snowy Day', 'Where the Wild Things Are', 'Guess How Much I Love You', 'Bear Snores On', or 'Dream Snow' (match that level of craft and warmth; NEVER copy those titles).",
          "- Use complete, graceful English with gentle rhythm, alliteration, sensory warmth, or cozy wonder.",
          "- NEVER use choppy baby-talk fragments, missing-comma command phrases, or stripped-down toddler-page grammar (NEVER write broken phrases like 'My Turn Star', 'You Hold I Hang', or 'Little Hands Soft Star').",
          "- NEVER give away the ending or state a moral lesson (avoid 'Jo Finds a Low Branch' or 'Jo Learns to Share').",
        ].join("\n");

      case "early-reader-5-7":
        return [
          `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Early Reader):`,
          "- Playful, vivid, rhythmic, and easy to say aloud, with a spark of curiosity, humor, or wonder.",
          "- Use natural, complete English phrasing — never choppy keyword fragments or didactic 'Learns to...' titles.",
          "- Keep it cover-friendly (generally 2–6 words) and evoke a clear, delightful picture in the reader's mind.",
        ].join("\n");

      case "middle-grade-8-12":
        return [
          `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Middle Grade):`,
          "- Imaginative, atmospheric, intriguing, and memorable — promising adventure, mystery, humor, or heart.",
          "- Build around a vivid concrete image, curious place, or evocative phrase rather than a flat plot summary.",
        ].join("\n");

      case "young-adult-13-18":
        return [
          `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Young Adult):`,
          "- Emotionally charged, poetic, sharp, and resonant — using vivid imagery, metaphor, or poignant contrast.",
          "- Avoid clichés and flat topic labels; make it sound like a standout cover on a bookstore table.",
        ].join("\n");

      case "adult-18-plus":
        return isNonfiction
          ? [
              `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Adult Nonfiction):`,
              "- Pair a memorable, crisp main title with an optional clear, purposeful subtitle only when it adds genuine clarity.",
              "- Avoid dry textbook boilerplate unless the genre itself is Textbooks.",
            ].join("\n")
          : [
              `AUDIENCE TITLE CRAFT (${audienceProfile.label} — Adult Fiction):`,
              "- Literary and commercial elegance: vivid sensory imagery, emotional tension, crisp rhythm, and an unmistakable genre signal.",
              "- Avoid worn-out templates ('The [Job]'s Secret', 'Echoes of...', 'The Last...') and flat premise summaries.",
            ].join("\n");
    }
  }

  if (isNonfiction) {
    return [
      `GENRE TITLE CRAFT (${genre} — Nonfiction):`,
      "- Combine an evocative, memorable main title with clear reader promise (and an optional crisp subtitle only if helpful).",
      "- Avoid generic 'Guide to...' or 'Everything About...' labels unless elevated by a distinctive angle.",
    ].join("\n");
  }

  return [
    `GENRE TITLE CRAFT (${genre || "Fiction"}):`,
    "- Create a poetic, bookstore-ready title with a concrete recurring image, emotional resonance, and natural spoken rhythm.",
    "- Signal the genre and mood in two seconds without summarizing the plot or spoiling the ending.",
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
    "1. NATURAL, COMPLETE ENGLISH: Every title must make immediate, effortless sense BEFORE someone opens the book. Never output broken fragments, telegraphic word mashups, or missing-punctuation pairs (e.g., NEVER 'My Turn Star', 'You Hold I Hang', 'Up Down Merry Christmas').",
    "2. POETIC SOUND & RHYTHM: Say every candidate aloud. Favor musical cadence, gentle rhythm, balanced phrasing, sensory imagery, or subtle alliteration that lingers in memory.",
    "3. EMOTIONAL PULL & WONDER: Act like a billboard for the book's heart and atmosphere — spark curiosity, warmth, or intrigue without explaining the whole plot, spoiling the ending, or preaching a lesson.",
    "4. SPECIFICITY OVER CLICHÉ: Ground the title in a concrete, evocative image or poetic phrase from the book's world. Reject generic seasonal labels ('A Christmas Story', 'The Magic of Christmas') and tired templates ('The [Job]'s Secret/Daughter/Promise', 'Echoes of...', 'Shadows of the...').",
    "5. COVER-READY SHAPE: Aim for 2–7 words for fiction and picture books (clear, readable on a cover, easy to spell and remember). Use punctuation (commas, apostrophes, question marks, colons) naturally and sparingly only when it genuinely improves rhythm or clarity.",
    "",
    buildAudienceTitleGuidance(genre, audienceProfile),
  ].join("\n");
}

/**
 * Fast, deterministic sanity filter to catch obviously broken, nonsensical,
 * or cliché titles before they ever reach the user.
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

  // Catch missing-punctuation choppy command/clause mashups like:
  // "You Hold I Hang", "Pat the Branch Hang the Star", "One Soft Star One Big Cuddle"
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

  // Catch awkward double-noun / bare imperative collisions like "My Turn Star"
  if (/^my\s+turn\s+[a-z]+$/i.test(title)) {
    reasons.push("Awkward, ungrammatical phrase");
  }

  return { ok: reasons.length === 0, reasons };
}

/**
 * Fail-closed AI Editorial Title Critic.
 * Evaluates a list of candidate titles against the book's concept, genre, and
 * audience, scoring each on natural English sense, poetic craft, emotional pull,
 * and genre/cover fit.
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
        content: `You are a senior acquisitions editor and publishing house title director reviewing candidate book titles. Be strict and honest — reject mediocre, clunky, nonsensical, baby-talk, or generic titles.

Score EACH candidate from 1 to 10 on four criteria:
- senseAndGrammar: Does it read as natural, grammatical English that makes immediate sense BEFORE reading the book? (Score <= 5 for choppy fragments, missing-comma mashups, awkward word order, or nonsense like "My Turn Star".)
- poeticCraft: Does it have genuine beauty, musical rhythm, imagery, warmth, or lyrical flow when spoken aloud? (Score <= 6 for flat, literal, or prosaic phrasing.)
- emotionalPull: Does it spark wonder, warmth, or curiosity without spoiling the ending, preaching a lesson, or using tired clichés?
- genreAndCoverFit: Does it immediately fit the ${genre} genre, ${audienceLabel} audience, and look like a real published book cover?

Pass/Reject rule:
- Set verdict to "pass" ONLY if senseAndGrammar >= 8, poeticCraft >= 8, emotionalPull >= 7, genreAndCoverFit >= 7, and you would genuinely be proud to put this title on a bookstore table.
- Otherwise set verdict to "reject" and explain concisely what is weak.

Return ONLY valid JSON:
{"reviews":[{"title":"exact candidate title","senseAndGrammar":1-10,"poeticCraft":1-10,"emotionalPull":1-10,"genreAndCoverFit":1-10,"verdict":"pass"|"reject","reason":"one concise editorial sentence"}]}`,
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
    const emotionalPull = clampScore(item?.emotionalPull);
    const genreAndCoverFit = clampScore(item?.genreAndCoverFit);
    const average = Number(
      ((senseAndGrammar + poeticCraft + emotionalPull + genreAndCoverFit) / 4).toFixed(2),
    );
    const rawVerdict = String(item?.verdict || "").toLowerCase() === "pass" ? "pass" : "reject";
    // Fail-closed threshold enforcement regardless of model leniency
    const passesThresholds =
      rawVerdict === "pass" &&
      senseAndGrammar >= 8 &&
      poeticCraft >= 8 &&
      emotionalPull >= 7 &&
      genreAndCoverFit >= 7 &&
      average >= 8;

    results.set(key, {
      senseAndGrammar,
      poeticCraft,
      emotionalPull,
      genreAndCoverFit,
      average,
      verdict: passesThresholds ? "pass" : "reject",
      reason: String(item?.reason || "").trim() || (passesThresholds ? "Strong editorial fit." : "Below editorial title quality bar."),
    });
  }

  return results;
}
