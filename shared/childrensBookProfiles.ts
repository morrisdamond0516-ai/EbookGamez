export type ChildAudienceBand =
  | "toddler-2-3"
  | "preschool-3-5"
  | "early-reader-5-7"
  | "middle-grade-8-12"
  | "young-adult-13-18"
  | "adult-18-plus";

export type ChildAudienceProfile = {
  id: ChildAudienceBand;
  label: string;
  ageRange: string;
  genre?: "Children's Fiction" | "Young Adult Fiction";
  format: "picture-book" | "early-reader" | "chapter-book" | "young-adult" | "adult";
  pageCount?: number;
  minWordsPerPage?: number;
  maxWordsPerPage?: number;
  illustrationsPerPage?: number;
  requirements: string[];
};

export const CHILD_AUDIENCE_PROFILES: Record<ChildAudienceBand, ChildAudienceProfile> = {
  "toddler-2-3": {
    id: "toddler-2-3",
    label: "Toddlers (ages 2–3)",
    ageRange: "2–3",
    genre: "Children's Fiction",
    format: "picture-book",
    pageCount: 8,
    minWordsPerPage: 3,
    maxWordsPerPage: 18,
    illustrationsPerPage: 1,
    requirements: [
      "Create exactly 8 numbered story pages; keep the title outside the story-page count and resolve the story on page 8.",
      "Build the story around a joyful, playful, imaginative concept (funny animals, whimsical surprises, or delightful discoveries) rather than a dull everyday chore.",
      "Use concrete, familiar objects and actions; limit each story page to 3–18 words and at most 2 short sentences.",
      "Use gentle repetition, rhythm, simple read-aloud language, and large, high-contrast text with generous whitespace.",
      "Give every story page exactly one detailed [ILLUSTRATION:] marker that depicts that page's scene.",
      "Keep the story emotionally safe and reassuring: no peril, frightening surprises, shame, or unresolved distress.",
      "Avoid abstract explanations, long descriptions, complex subplots, and vocabulary beyond a toddler's everyday world.",
      "After the last story page, add 4–8 short child activities such as counting, sounds, movement, drawing, making, kindness, bedtime, or story words. Do not add grown-up packets, read-aloud essays, discussion guides, or author notes.",
    ],
  },
  "preschool-3-5": {
    id: "preschool-3-5",
    label: "Preschool picture book (ages 3–5)",
    ageRange: "3–5",
    genre: "Children's Fiction",
    format: "picture-book",
    pageCount: 12,
    minWordsPerPage: 5,
    maxWordsPerPage: 30,
    illustrationsPerPage: 1,
    requirements: [
      "Create exactly 12 numbered story pages; keep the title outside the story-page count and resolve the story on page 12.",
      "Build the story around a joyful, imaginative, playful concept with charm, humor, or wonder rather than a plain everyday chore.",
      "Use familiar words, short sentences, a clear repeated phrase, and one simple emotional idea.",
      "Keep each story page between 5 and 30 words, normally 1–2 short sentences.",
      "Use large, high-contrast text with generous whitespace.",
      "Give every story page exactly one detailed [ILLUSTRATION:] marker that depicts that page's scene.",
      "Make it enjoyable as a caregiver read-aloud and understandable from the pictures and context.",
      "Use a gentle, solvable problem; avoid frightening peril, graphic harm, shame, or unresolved distress.",
      "After the last story page, add 4–8 short child activities such as counting, sounds, movement, drawing, making, kindness, bedtime, or story words. Do not add grown-up packets, read-aloud essays, discussion guides, or author notes.",
    ],
  },
  "early-reader-5-7": {
    id: "early-reader-5-7",
    label: "Early reader (ages 5–7)",
    ageRange: "5–7",
    genre: "Children's Fiction",
    format: "early-reader",
    pageCount: 16,
    minWordsPerPage: 10,
    maxWordsPerPage: 45,
    illustrationsPerPage: 1,
    requirements: [
      "Create exactly 16 numbered story pages; keep the title outside the story-page count and finish the story on page 16.",
      "Use short sentences, familiar high-frequency words, predictable sentence patterns, and limited new vocabulary.",
      "Keep each story page between 10 and 45 words, generally 1–4 short sentences.",
      "Use clear, comfortably large text with generous whitespace.",
      "Give every story page exactly one detailed [ILLUSTRATION:] marker that depicts that page's scene.",
      "Use repetition to build reading confidence without making the story feel mechanical.",
      "Keep conflict concrete and reassuring; no adult themes, graphic harm, or frightening peril.",
      "After the last story page, add 4–8 short child activities such as counting, sounds, movement, drawing, making, kindness, bedtime, or story words. Do not add grown-up packets, read-aloud essays, discussion guides, or author notes.",
    ],
  },
  "middle-grade-8-12": {
    id: "middle-grade-8-12",
    label: "Middle grade (ages 8–12)",
    ageRange: "8–12",
    genre: "Children's Fiction",
    format: "chapter-book",
    requirements: [
      "Write for independent readers ages 8–12, with clear but not simplistic vocabulary and varied sentence length.",
      "Use a child or preteen protagonist with meaningful agency, age-appropriate stakes, and an earned resolution.",
      "Avoid explicit sexual content, graphic violence, substance use, and adult-only themes.",
      "Use chapter lengths and complexity appropriate to middle-grade readers; do not write a toddler picture book.",
    ],
  },
  "young-adult-13-18": {
    id: "young-adult-13-18",
    label: "Young adult (ages 13–18)",
    ageRange: "13–18",
    genre: "Young Adult Fiction",
    format: "young-adult",
    requirements: [
      "Write for teen readers ages 13–18 with an authentic teen perspective and meaningful agency.",
      "Use emotionally honest themes and real stakes without writing down to the reader.",
      "Do not include explicit sexual content or graphic torture; keep profanity within a mild range.",
      "Let the teen protagonist make consequential choices; adults may support but should not solve the central conflict.",
    ],
  },
  "adult-18-plus": {
    id: "adult-18-plus",
    label: "Adult (ages 18+)",
    ageRange: "18+",
    format: "adult",
    requirements: [
      "Write for adult readers ages 18 and older with mature perspectives, complex themes, and nuanced characters or expert-level nonfiction depth.",
      "Use full-length adult chapter structure and vocabulary suited to the chosen genre.",
      "Do not generate children's picture books, middle-grade stories, or young-adult school-age premises.",
      "Use adult fiction or nonfiction genres only; never select Children's Fiction or Young Adult Fiction.",
    ],
  },
};

export function getChildAudienceProfile(
  value: unknown,
): ChildAudienceProfile | null {
  if (typeof value !== "string" || !(value in CHILD_AUDIENCE_PROFILES)) return null;
  return CHILD_AUDIENCE_PROFILES[value as ChildAudienceBand];
}

export function formatChildAudienceRequirements(profile: ChildAudienceProfile): string {
  return [
    `INTENDED READERS: ages ${profile.ageRange} (${profile.label}).`,
    `BOOK FORMAT: ${profile.format}.`,
    ...profile.requirements.map((requirement) => `- ${requirement}`),
  ].join("\n");
}

export function normalizeChildPictureBookOutline(
  outline: string,
  profile: ChildAudienceProfile,
): string {
  if (!profile.pageCount) return outline;
  const headings = [...outline.matchAll(/^##\s*Chapter\s+(\d+)\s*:\s*Page\s+(\d+)\b[^\n]*/gim)];
  if (headings.length !== profile.pageCount) {
    throw new Error(
      `${profile.label} outline must contain exactly ${profile.pageCount} numbered story pages; received ${headings.length}.`,
    );
  }

  const pages: string[] = [];
  for (let index = 0; index < headings.length; index++) {
    const match = headings[index];
    const chapterNumber = Number(match[1]);
    const pageNumber = Number(match[2]);
    if (chapterNumber !== index + 1 || pageNumber !== index + 1) {
      throw new Error(`${profile.label} outline pages must be numbered sequentially from 1.`);
    }
    const end = index + 1 < headings.length ? headings[index + 1].index! : outline.length;
    const block = outline.slice(match.index!, end).trim();
    const markerCount = [...block.matchAll(/\[ILLUSTRATION:/gi)].length;
    if (markerCount !== profile.illustrationsPerPage) {
      throw new Error(
        `${profile.label} outline page ${pageNumber} must contain exactly ${profile.illustrationsPerPage} illustration marker.`,
      );
    }
    pages.push(block);
  }
  return pages.join("\n\n");
}

export function validateChildPictureBookContent(
  content: string,
  profile: ChildAudienceProfile,
): string[] {
  if (!profile.pageCount || !profile.minWordsPerPage || !profile.maxWordsPerPage) return [];
  const story = splitPictureBookBackMatter(content).story;
  const headings = [...story.matchAll(/^##\s*Chapter\s+(\d+)\s*:\s*Page\s+(\d+)\b[^\n]*/gim)];
  const issues: string[] = [];

  if (headings.length !== profile.pageCount) {
    issues.push(
      `${profile.label} requires exactly ${profile.pageCount} story pages; found ${headings.length}.`,
    );
  }

  const seenPageNumbers = new Set<number>();
  for (let i = 0; i < headings.length; i++) {
    const match = headings[i];
    const pageNumber = Number(match[2]);
    const pageStart = match.index! + match[0].length;
    const pageEnd = i + 1 < headings.length ? headings[i + 1].index! : story.length;
    const pageBody = story.slice(pageStart, pageEnd).trim();
    const prose = pageBody.replace(/\[ILLUSTRATION:[^\]]*\]/gi, "").trim();
    const wordCount = prose.split(/\s+/).filter(Boolean).length;
    const illustrationCount = [...pageBody.matchAll(/\[ILLUSTRATION:/gi)].length;

    if (seenPageNumbers.has(pageNumber)) {
      issues.push(`Story page ${pageNumber} is duplicated.`);
    }
    seenPageNumbers.add(pageNumber);

    if (wordCount < profile.minWordsPerPage || wordCount > profile.maxWordsPerPage) {
      issues.push(
        `Story page ${pageNumber} has ${wordCount} words; ${profile.label} allows ${profile.minWordsPerPage}–${profile.maxWordsPerPage}.`,
      );
    }
    if (illustrationCount !== profile.illustrationsPerPage) {
      issues.push(
        `Story page ${pageNumber} has ${illustrationCount} illustration markers; it requires exactly ${profile.illustrationsPerPage}.`,
      );
    }
  }

  for (let pageNumber = 1; pageNumber <= profile.pageCount; pageNumber++) {
    if (!seenPageNumbers.has(pageNumber)) issues.push(`Story page ${pageNumber} is missing.`);
  }
  return issues;
}

/**
 * Detect short illustrated children's picture books (toddlers ages 2–3, preschool ages 3–5,
 * early readers ages 5–7) so the reader can hide internal "Chapter N: Page N" headings and
 * display large, page-filling storybook text without affecting locked novel pagination.
 */
export function isChildrensPictureBookContent(
  content: string | null | undefined,
  genre?: string | null,
): boolean {
  if (!content || !genre) return false;
  if (!/children/i.test(genre)) return false;

  const pageHeadings = [...content.matchAll(/^##\s*Chapter\s+\d+\s*:\s*Page\s+\d+\b[^\n]*/gim)];
  if (pageHeadings.length >= 4 && pageHeadings.length <= 24) {
    return true;
  }

  const chapterHeadings = [...content.matchAll(/^##\s*(?:Chapter|Page)\s+\d+\b[^\n]*/gim)];
  if (chapterHeadings.length >= 4 && chapterHeadings.length <= 20) {
    let totalProseWords = 0;
    for (let i = 0; i < chapterHeadings.length; i++) {
      const start = chapterHeadings[i].index! + chapterHeadings[i][0].length;
      const end = i + 1 < chapterHeadings.length ? chapterHeadings[i + 1].index! : content.length;
      const prose = content
        .slice(start, end)
        .replace(/\[ILLUSTRATION:[^\]]*\]/gi, "")
        .replace(/^---$/gm, "")
        .trim();
      totalProseWords += prose.split(/\s+/).filter(Boolean).length;
    }
    const avgWordsPerPage = totalProseWords / chapterHeadings.length;
    if (avgWordsPerPage > 0 && avgWordsPerPage <= 60) {
      return true;
    }
  }

  return false;
}

export interface PictureBookBackMatterSplit {
  story: string;
  backMatter: string;
}

export interface PictureBookBackMatterSection {
  title: string;
  content: string;
}

/**
 * Picture-book activity pages live after the last numbered story page and start
 * with a `#` heading. Keep them out of the story-page validator and the
 * large-type picture-book layout.
 */
export function splitPictureBookBackMatter(
  content: string | null | undefined,
): PictureBookBackMatterSplit {
  const raw = content || "";
  if (!raw.trim()) return { story: "", backMatter: "" };

  const pageHeadings = [...raw.matchAll(/^##\s*Chapter\s+\d+\s*:\s*Page\s+\d+\b[^\n]*/gim)];
  if (pageHeadings.length < 4) return { story: raw, backMatter: "" };

  const last = pageHeadings[pageHeadings.length - 1];
  const afterLastStart = last.index! + last[0].length;
  const afterLast = raw.slice(afterLastStart);
  const backMatch = afterLast.match(/\n#\s+\S/);
  if (backMatch?.index == null) return { story: raw, backMatter: "" };

  const splitAt = afterLastStart + backMatch.index + 1;
  return {
    story: raw.slice(0, splitAt).trimEnd(),
    backMatter: raw.slice(splitAt).trim(),
  };
}

export function parsePictureBookBackMatter(
  backMatter: string | null | undefined,
): PictureBookBackMatterSection[] {
  const raw = (backMatter || "").trim();
  if (!raw) return [];

  const sections: PictureBookBackMatterSection[] = [];
  let current: PictureBookBackMatterSection | null = null;
  let buffer: string[] = [];

  for (const line of raw.split("\n")) {
    const heading = line.trim().match(/^#\s+(.+)$/);
    if (heading && !line.trim().startsWith("##")) {
      if (current) {
        current.content = buffer.join("\n").trim();
        sections.push(current);
      }
      current = { title: heading[1].replace(/\*+/g, "").trim(), content: "" };
      buffer = [];
      continue;
    }
    buffer.push(line);
  }

  if (current) {
    current.content = buffer.join("\n").trim();
    sections.push(current);
  } else if (buffer.join("\n").trim()) {
    sections.push({ title: "Activities", content: buffer.join("\n").trim() });
  }

  return sections.filter((section) => section.title || section.content);
}

/**
 * Short illustrated children's books — picture books and early readers, typically
 * ages 2–8 with about 4–24 story pages. This is a book type and age band, not one
 * title and not one page count. Middle-grade chapter books stay on the novel path.
 *
 * Draft2Digital lesson (My Tree Snows Popcorn for Christmas!, 2026-12):
 * D2D marked the EPUB Needs Attention for insufficient length when story pages
 * were empty or the file held only about 279 story words. The lasting store fix
 * is a complete EPUB: every story page keeps its text and illustration, then
 * 4–8 child activities. Do not pad these books with grown-up packets to chase
 * novel word counts, and do not present the short story as numbered chapters.
 */
export const PICTURE_BOOK_MIN_CHILD_ACTIVITIES = 4;
export const PICTURE_BOOK_MAX_CHILD_ACTIVITIES = 8;
export const PICTURE_BOOK_STORE_MIN_WORDS = 600;

export const PICTURE_BOOK_STORE_POLICY = {
  bookType: "children's picture book or early reader",
  ages: "2–8",
  storyPages: "about 4–24 short illustrated pages",
  notFor: "middle-grade chapter books and longer children's novels",
  d2dIncident:
    "Draft2Digital Needs Attention / insufficient length when a picture-book EPUB had empty pages or only the short story (~279 words).",
  d2dEpubReject:
    "Draft2Digital refused the EPUB as unreadable when container.xml used the wrong namespace or a rezip compressed the mimetype file.",
  storeFix:
    "Ship story text plus every illustration, then 4–8 child activities. Contents list The Story, then the activities.",
  assemble:
    "Build every picture-book store EPUB the same way: valid EPUB container, story pages that show only the story sentences and pictures, hidden detector headings for Draft2Digital, contents listing The Story then the activities, and 4–8 child activities after the story.",
} as const;

const PICTURE_BOOK_SKIP_BACK_MATTER =
  /grown-?ups|reading this book together|read-?aloud|let'?s talk about|talk about the story|note from the author/i;

export function selectPictureBookChildActivities(
  sections: PictureBookBackMatterSection[],
): PictureBookBackMatterSection[] {
  return sections
    .filter((section) => section.title && !PICTURE_BOOK_SKIP_BACK_MATTER.test(section.title))
    .slice(0, PICTURE_BOOK_MAX_CHILD_ACTIVITIES);
}

export function usesPictureBookStoreDesign(
  content: string | null | undefined,
  genre?: string | null,
): boolean {
  const split = splitPictureBookBackMatter(content);
  return isChildrensPictureBookContent(split.story || content, genre);
}

export function buildDefaultPictureBookChildActivities(
  title: string,
): PictureBookBackMatterSection[] {
  const book = title.trim() || "this story";
  return [
    {
      title: "Count the Pictures",
      content: `Look back through ${book}. Count the things you see on each page. Hold up one finger for each one.`,
    },
    {
      title: "Sound Word Game",
      content: `Find a sound word in ${book}. Say it in a loud voice, then a whisper, then a silly voice.`,
    },
    {
      title: "Move Like the Story",
      content: `Stand up and act out one page from ${book}. Stretch, wiggle, and freeze when the page ends.`,
    },
    {
      title: "Draw Your Favorite Page",
      content: `Draw the picture you liked best in ${book}. Add one new thing of your own.`,
    },
    {
      title: "Make Something from the Story",
      content: `Use paper, crayons, or safe things from home to make one object from ${book}.`,
    },
    {
      title: "Kindness Moment",
      content: `Do one kind thing the way a friend in ${book} would. Then tell someone what you did.`,
    },
    {
      title: "Bedtime Countdown",
      content: "Take a slow breath. Wiggle your toes. Stretch. Think of one happy thing. Whisper goodnight.",
    },
    {
      title: "Story Words",
      content: `Pick three words from ${book}. Say each word, then use it in a new sentence.`,
    },
  ];
}

function formatPictureBookBackMatter(sections: PictureBookBackMatterSection[]): string {
  return sections
    .map((section) => `# ${section.title}\n\n${section.content}`.trim())
    .join("\n\n");
}

/** Keep story pages, drop grown-up packets, and ensure 4–8 child activities. */
export function ensurePictureBookStoreContent(
  content: string,
  title: string,
  genre?: string | null,
): string {
  if (!usesPictureBookStoreDesign(content, genre)) return content;
  const split = splitPictureBookBackMatter(content);
  const kept = selectPictureBookChildActivities(parsePictureBookBackMatter(split.backMatter));
  const activities =
    kept.length >= PICTURE_BOOK_MIN_CHILD_ACTIVITIES
      ? kept
      : [...kept, ...buildDefaultPictureBookChildActivities(title)].slice(
          0,
          PICTURE_BOOK_MAX_CHILD_ACTIVITIES,
        );
  return `${(split.story || content).trimEnd()}\n\n${formatPictureBookBackMatter(activities)}\n`;
}

export function pictureBookStoreIssues(
  content: string | null | undefined,
  genre?: string | null,
): string[] {
  if (!usesPictureBookStoreDesign(content, genre)) return [];
  const raw = content || "";
  const words = raw.trim() ? raw.trim().split(/\s+/).filter(Boolean).length : 0;
  const split = splitPictureBookBackMatter(raw);
  const activities = selectPictureBookChildActivities(parsePictureBookBackMatter(split.backMatter));
  const issues: string[] = [];
  if (activities.length < PICTURE_BOOK_MIN_CHILD_ACTIVITIES) {
    issues.push(
      `Picture books for ages ${PICTURE_BOOK_STORE_POLICY.ages} need ${PICTURE_BOOK_MIN_CHILD_ACTIVITIES}–${PICTURE_BOOK_MAX_CHILD_ACTIVITIES} child activities after the story`,
    );
  }
  if (words < PICTURE_BOOK_STORE_MIN_WORDS) {
    issues.push(
      `Picture-book store manuscript too thin for Draft2Digital (${words} words). ${PICTURE_BOOK_STORE_POLICY.d2dIncident} ${PICTURE_BOOK_STORE_POLICY.storeFix}`,
    );
  }
  return issues;
}

export interface PictureBookSpread {
  textLines: string[];
  illustrationLines: string[];
}

/**
 * Keep all story lines for a children's picture-book page together on the left page
 * and place its illustration marker(s) immediately opposite on the right page, even
 * if an illustration marker appeared mid-paragraph in the source manuscript.
 */
export function splitPictureBookPageContent(chapterContent: string): PictureBookSpread {
  const lines = chapterContent.split("\n");
  const textLines: string[] = [];
  const illustrationLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === "---") continue;
    if (/^\[(?:ILLUSTRATION|IMAGE|COMIC PANEL):\s*.+?\]$/i.test(trimmed)) {
      illustrationLines.push(trimmed);
    } else {
      textLines.push(trimmed);
    }
  }

  return { textLines, illustrationLines };
}

