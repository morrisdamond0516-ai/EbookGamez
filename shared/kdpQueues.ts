/**
 * KDP work queues — frozen until you expand them on purpose.
 * uploadNow = package & submit
 * fixLater  = do NOT upload; resume when you choose
 */

export type KdpQueueItem = {
  draftId: number;
  /** Catalog ID when known/stable; null if ID mismatch risk */
  catalogId: number | null;
  title: string;
  genre: string;
  reason: string;
};

/** Completely ready fiction to upload (originals — not public-domain classics). */
export const KDP_UPLOAD_NOW: KdpQueueItem[] = [
  // —— From your chosen shortlist ——
  { draftId: 630, catalogId: 620, title: "A Carpenter's Quiet Promise", genre: "Romance", reason: "Chosen list; complete romance (renamed from \"The Bookshop on Maple Street: A Small-Town Romance\" — Amazon collision)" },
  { draftId: 629, catalogId: 678, title: "Dancing in the Rain at Midnight: A Second-Chance Love Story", genre: "Romance", reason: "Chosen list; complete romance" },
  { draftId: 635, catalogId: 658, title: "The House That Remembers: A Gothic Horror Novel", genre: "Horror", reason: "Chosen list; complete horror" },
  { draftId: 640, catalogId: 626, title: "The Memory Merchant: A Cyberpunk Noir", genre: "Science Fiction", reason: "Chosen list; complete sci-fi" },
  { draftId: 708, catalogId: 711, title: "The Neighbor's Lie", genre: "Thriller", reason: "Chosen list; complete thriller" },
  { draftId: 709, catalogId: 713, title: "The Last Upload", genre: "Science Fiction", reason: "Chosen list; complete sci-fi" },

  // —— High-money romance / romantasy ——
  { draftId: 717, catalogId: 712, title: "Readathon Rivals on Paper Street", genre: "Romance", reason: "Bookish romance demand" },
  { draftId: 627, catalogId: 656, title: "Letters Across the Lavender Fields: A Provence Love Story", genre: "Romance", reason: "Escape romance" },
  { draftId: 628, catalogId: 616, title: "The Lighthouse Keeper's Promise: A Coastal Romance", genre: "Romance", reason: "Coastal romance" },
  { draftId: 212, catalogId: 316, title: "Fated Threads", genre: "Romance", reason: "Romantasy demand" },
  { draftId: 106, catalogId: 251, title: "Time Traveler's Heart: A Love Story Across Centuries", genre: "Romance", reason: "Time-travel romance" },
  { draftId: 718, catalogId: null, title: "The House on Briar Lane", genre: "Romance", reason: "Complete romance" },
  { draftId: 254, catalogId: null, title: "The Echo of Us", genre: "Romance", reason: "Complete romance" },
  { draftId: 711, catalogId: null, title: "Love in Extra Innings", genre: "Romance", reason: "Sports romance niche" },
  { draftId: 28, catalogId: null, title: "Forbidden Chemistry", genre: "Romance", reason: "Complete romance" },
  { draftId: 75, catalogId: null, title: "Love Beyond Algorithms", genre: "Romance", reason: "Complete romance" },

  // —— Thriller / mystery / horror ——
  { draftId: 639, catalogId: 590, title: "The Last Transmission from Colony Seven: A Deep Space Mystery", genre: "Science Fiction", reason: "Space mystery" },
  { draftId: 632, catalogId: null, title: "The Cipher in the Clocktower: A Historical Whodunit", genre: "Mystery / Thriller", reason: "Historical mystery" },
  { draftId: 634, catalogId: null, title: "The Beekeeper's Secret: A Village Mystery", genre: "Mystery / Thriller", reason: "Cozy/village mystery" },
  { draftId: 637, catalogId: null, title: "Harvest Moon Rising: Folk Horror of the American Heartland", genre: "Horror", reason: "Folk horror niche" },
  { draftId: 638, catalogId: null, title: "The Dollmaker's Workshop: A Psychological Horror Story", genre: "Horror", reason: "Psychological horror" },
  { draftId: 712, catalogId: null, title: "Secrets of Hollowmere Hall", genre: "Horror", reason: "Gothic/horror" },
  { draftId: 244, catalogId: null, title: "The Endless Carnival", genre: "Horror", reason: "Complete horror" },
  { draftId: 217, catalogId: null, title: "Static in the Deadband: The Briar Hollow Dossier", genre: "Horror", reason: "Complete horror" },
  { draftId: 515, catalogId: null, title: "Influencer Cult Wellness Retreat Mystery A Psychological Thriller About Social M", genre: "Mystery / Thriller", reason: "Psych thriller trend" },
  { draftId: 282, catalogId: null, title: "The Women Codebreakers of WWII A historical fiction thriller set inside Bletchle", genre: "Historical Fiction", reason: "WWII thriller demand" },

  // —— Sci-fi / fantasy ——
  { draftId: 716, catalogId: 710, title: "Afterlight: The Astronaut Who Brought Back the Missing Sky", genre: "Science Fiction", reason: "Emotional sci-fi" },
  { draftId: 612, catalogId: null, title: "The Cartographer of Forgotten Realms: A High Fantasy Epic", genre: "Fantasy", reason: "Epic fantasy" },
  { draftId: 613, catalogId: null, title: "The Last Dragonbinder: Chronicles of the Ember Throne", genre: "Fantasy", reason: "Dragon fantasy" },
  { draftId: 614, catalogId: null, title: "The Weaver of Storms: A Tale of Elemental Magic and Rebellion", genre: "Fantasy", reason: "Elemental fantasy" },
  { draftId: 714, catalogId: null, title: "The Midnight Librarian", genre: "Fantasy", reason: "Bookish fantasy" },
  { draftId: 707, catalogId: null, title: "The Ember Bond", genre: "Fantasy", reason: "Complete fantasy" },
  { draftId: 615, catalogId: null, title: "Thornwood Academy: The Scholarship of Shadows", genre: "Fantasy", reason: "Academy fantasy" },
  { draftId: 616, catalogId: null, title: "The Alchemist's Heir: Blood, Gold, and the Philosopher's Burden", genre: "Fantasy", reason: "Complete fantasy" },
  { draftId: 262, catalogId: null, title: "The Clockmaker's Heir", genre: "Fantasy", reason: "Complete fantasy" },
  { draftId: 270, catalogId: null, title: "The Forgotten Pantheon", genre: "Fantasy", reason: "Complete fantasy" },
  { draftId: 617, catalogId: null, title: "The Siege of the Iron Coast: A Sweeping Saga of War and Honor", genre: "Fantasy", reason: "Epic fantasy" },
  { draftId: 149, catalogId: 156, title: "Branchpoint Reverie: A Multiverse of Choice-Driven Realities", genre: "Science Fiction", reason: "Multiverse sci-fi" },
  { draftId: 501, catalogId: null, title: "The Subscription Society A Near-Future Dystopia Where Housing, Healthcare, and F", genre: "Dystopian", reason: "Near-future dystopia" },
  { draftId: 220, catalogId: null, title: "Echoes of the Blackout: Humanity's Greatest Threat", genre: "Dystopian", reason: "Complete dystopia" },
];

/** Needs work before KDP — tracked so we don't forget or re-audit endlessly. */
export const KDP_FIX_LATER: KdpQueueItem[] = [
  { draftId: 825, catalogId: 730, title: "Plumbing Fundamentals", genre: "DIY", reason: "Manuscript pulled from live; still needs licensed review + disclaimer before KDP" },
  { draftId: 823, catalogId: 735, title: "HVAC Fundamentals", genre: "DIY", reason: "Manuscript pulled from live; still needs licensed review + disclaimer before KDP" },
  { draftId: 706, catalogId: 665, title: "The Complete Home Electrical Wiring Guide", genre: "DIY", reason: "Needs licensed review + disclaimer + diagram export" },
  { draftId: 470, catalogId: 370, title: "The 30-Day Home EV Charging Guide", genre: "DIY", reason: "Electrical safety review + currency of rebates" },
  { draftId: 468, catalogId: 566, title: "Product Photography for Etsy Amazon Sellers", genre: "How-to", reason: "Embed 39 illustrations; policy wording" },
  { draftId: 512, catalogId: 452, title: "Sell Digital Products with Canva Etsy", genre: "How-to", reason: "Embed illustrations; no earnings guarantees" },
  { draftId: 665, catalogId: 666, title: "Watercolor Painting for Absolute Beginners", genre: "Art", reason: "Need real step-by-step art, not captions" },
  { draftId: 301, catalogId: 501, title: "High-Protein Meal Prep Cookbook for Busy People", genre: "Cookbook", reason: "Illustration placeholders; recipe/nutrition review" },
  { draftId: 353, catalogId: 536, title: "Air Fryer Mediterranean", genre: "Cookbook", reason: "Verify 60 recipes + soften health claims" },
  { draftId: 327, catalogId: 466, title: "High-Protein High-Fiber Meal Prep for GLP-1 Users", genre: "Cookbook", reason: "Medical/nutrition review + title cleanup" },
  { draftId: 356, catalogId: 323, title: "GLP-1 Weight Loss Without the Shots", genre: "Health", reason: "HIGH RISK medical claims" },
  { draftId: 408, catalogId: 181, title: "The Perimenopause Blueprint (Ages 35-50)", genre: "Health", reason: "HIGH RISK medical claims; soften Fix language" },
  { draftId: 336, catalogId: 530, title: "Anxious Attachment Modern Dating", genre: "Self-help", reason: "Clinical boundaries + title reconciliation" },
  { draftId: 316, catalogId: 227, title: "Dopamine Reset Motivation", genre: "Self-help", reason: "Substantiate claims; no neurological guarantees" },
  { draftId: 302, catalogId: 199, title: "30-Day Nervous System Reset Workbook", genre: "Workbook", reason: "Clinical review; better as paperback" },
  { draftId: 369, catalogId: 303, title: "ADHD-Friendly Productivity Workbook", genre: "Workbook", reason: "Outline reconcile; clinical; paperback" },
  { draftId: 661, catalogId: 670, title: "The Anxiety Workbook: 12 Weeks of CBT Exercises", genre: "Workbook", reason: "Clinical review; paperback worksheets" },
  { draftId: 385, catalogId: 401, title: "Kawaii Food Drink Coloring Book", genre: "Coloring", reason: "Print-only; art pages not in EPUB text" },
  { draftId: 332, catalogId: 261, title: "Cozy Fantasy Coloring Book", genre: "Coloring", reason: "Print-only; verify art PDF" },
  { draftId: 437, catalogId: 429, title: "Mindful Mandalas Patterns for Anxiety Relief Guided Coloring Prompts Daily Calm Challenges", genre: "Coloring", reason: "Print-only; verify art + claims" },
  { draftId: 729, catalogId: 709, title: "Kindergarten Reading & Writing: Complete School Year", genre: "Children's Education", reason: "Paperback first; educator review; embed 51 illustrations" },
  { draftId: 734, catalogId: 698, title: "Grade 1 Mathematics: Complete School Year", genre: "Children's Education", reason: "Paperback first; answer keys; educator review" },
  { draftId: 954, catalogId: null, title: "Grade 8 Computer Science Foundations", genre: "Education", reason: "Incomplete vs outline (if present on prod)" },
  { draftId: 804, catalogId: null, title: "College Composition I", genre: "Education", reason: "Manuscript pulled from live (local #804); confirm quality gate before KDP" },
];

export const KDP_FICTION_DEFAULTS = {
  sexuallyExplicit: "No" as const,
  primaryAudience: "Adult" as const,
  readingAgeFrom: 18,
  readingAgeTo: 100,
  aiText: true,
  aiImages: true,
  suggestPriceEbook: "4.99",
};

/** Children's fiction ready for KDP (chapter books — not school textbooks). */
export type KdpKidsItem = KdpQueueItem & {
  readingAgeFrom: number;
  readingAgeTo: number;
  listingTitle?: string;
  description: string;
  categories: string[];
  keywords: string[];
  suggestPriceEbook: string;
};

export const KDP_KIDS_UPLOAD_NOW: KdpKidsItem[] = [
  {
    draftId: 725,
    catalogId: 721,
    title: "Captain Whiskers and the Pirate Moon",
    genre: "Children's Fiction",
    reason: "Complete humorous chapter book; strong painterly cover; ages 6–9",
    readingAgeFrom: 6,
    readingAgeTo: 9,
    description: `Captain Whiskers is a tuxedo cat with a dramatic pirate hat, a bathtub ship, and one big problem: the Pirate Moon has been testing hearts (and stealing selfishness) over Port Purrlore Harbor.

With first mate Mittens and gadget-loving Pip, Whiskers sails into a cheese-crater trap, faces an admiral who asks hard questions, and learns that the best treasure is sharing—plus maybe one very small explosion for style.

A warm, funny illustrated-leaning chapter book for kids who love animal adventures, gentle peril, and endings that feel like a hug from the whole harbor.`,
    categories: [
      "Books > Children's Books > Animals",
      "Books > Children's Books > Literature & Fiction > Chapter Books & Readers > Chapter Books",
      "Kindle Store > Kindle eBooks > Children's eBooks > Animals",
    ],
    keywords: [
      "cat pirate adventure kids",
      "funny chapter book ages 6-9",
      "animal friends bedtime read",
      "harbor adventure children",
      "humorous kids fantasy",
      "illustrated chapter book cats",
      "sharing kindness kids story",
    ],
    suggestPriceEbook: "3.99",
  },
  {
    draftId: 696,
    catalogId: null,
    title: "The Secret Library Under the Stairs: A Chapter Book for Young Readers",
    listingTitle: "The Secret Library Under the Stairs",
    genre: "Children's Fiction",
    reason: "Complete chapter book; strong cover; ages 7–10",
    readingAgeFrom: 7,
    readingAgeTo: 10,
    description: `Nine-year-old Lila finds a tiny door under the library stairs—and behind it, a secret archive where storybook characters are fading.

To save the shelves, she must solve riddles from classic tales, tell the truth when silence would be easier, and learn that stories aren't just escapes. They're responsibilities we carry together.

A magical chapter book for young readers who love libraries, mysteries, and endings that feel like keeping a promise.`,
    categories: [
      "Books > Children's Books > Literature & Fiction > Chapter Books & Readers > Chapter Books",
      "Books > Children's Books > Growing Up & Facts of Life > Friendship",
      "Kindle Store > Kindle eBooks > Children's eBooks > Literature & Fiction",
    ],
    keywords: [
      "secret library kids book",
      "chapter book ages 7-10",
      "magical library adventure",
      "friendship mystery children",
      "young readers fantasy",
      "books about reading kids",
      "storybook characters adventure",
    ],
    suggestPriceEbook: "3.99",
  },
  {
    draftId: 724,
    catalogId: 705,
    title: "Luna Ortiz and the Unbuttoning Stars",
    genre: "Children's Fiction",
    reason: "Bedtime fantasy; ending completed from outline; ages 6–10",
    readingAgeFrom: 6,
    readingAgeTo: 10,
    description: `Luna Ortiz is afraid of the dark—until a starwhale named Auralume invites her to sail the night sky and mend constellations that have come unbuttoned.

Guided by Tía Sera's star-button and her mother's lullaby, Luna learns that courage isn't the absence of fear. It's looking while you're still scared—and stitching wonder back into the dark.

A gentle, lyrical adventure perfect for bedtime read-alouds and young dreamers.`,
    categories: [
      "Books > Children's Books > Literature & Fiction > Chapter Books & Readers > Chapter Books",
      "Books > Children's Books > Growing Up & Facts of Life > Emotions & Feelings",
      "Kindle Store > Kindle eBooks > Children's eBooks > Science Fiction & Fantasy",
    ],
    keywords: [
      "bedtime fantasy kids",
      "stars constellation adventure",
      "courage fear feelings kids",
      "chapter book ages 6-10",
      "latinx girl fantasy children",
      "gentle magical adventure",
      "read aloud night sky",
    ],
    suggestPriceEbook: "3.99",
  },
  {
    draftId: 723,
    catalogId: 706,
    title: "The Clockwork Forest",
    genre: "Children's Fiction",
    reason: "STEM-leaning MG fantasy; ending completed from outline; ages 8–12",
    readingAgeFrom: 8,
    readingAgeTo: 12,
    description: `When a broken clockwork fox arrives at Juni's door, she discovers the forest itself runs on shared care—and its Heart is slipping out of time.

With friends Tomas and Lark, mentor Orin, and the fox Vesper, Juni must gather engraved instruction rings, trust many hands on one key, and learn that the Clockwork Forest isn't just gears in trees. It's a promise: we keep time best when we keep it together.

A middle-grade adventure for kids who love tinkering, friendship, and wonder with a STEM heart.`,
    categories: [
      "Books > Children's Books > Science, Nature & How It Works",
      "Books > Children's Books > Literature & Fiction > Chapter Books & Readers > Chapter Books",
      "Kindle Store > Kindle eBooks > Children's eBooks > Science Fiction & Fantasy",
    ],
    keywords: [
      "middle grade steampunk kids",
      "STEM fantasy adventure",
      "clockwork animals friendship",
      "chapter book ages 8-12",
      "forest magic kids novel",
      "teamwork problem solving kids",
      "mechanical fantasy children",
    ],
    suggestPriceEbook: "3.99",
  },
];

/** Kids titles that need more work before KDP (SEO titles / incomplete art / etc.). */
export const KDP_KIDS_FIX_LATER: KdpQueueItem[] = [
  { draftId: 444, catalogId: null, title: "Mindfulness Big Feelings Fiction for Kids…", genre: "Children's Fiction", reason: "Keyword-stuffed title; needs rename + clean description before KDP" },
  { draftId: 554, catalogId: null, title: "Diverse Mythology Retellings for Modern Kids…", genre: "Children's Fiction", reason: "Keyword-stuffed title; needs rename before KDP" },
  { draftId: 365, catalogId: null, title: "STEM Magic Quest Stories…", genre: "Children's Fiction", reason: "Keyword-stuffed title; needs rename before KDP" },
  { draftId: 286, catalogId: null, title: "Cozy Mystery Adventures for Ages 7 10…", genre: "Children's Fiction", reason: "Keyword-stuffed title; needs rename before KDP" },
  { draftId: 503, catalogId: null, title: "Eco-Adventure Climate Heroes…", genre: "Children's Fiction", reason: "Keyword-stuffed title; needs rename before KDP" },
];
