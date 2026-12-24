/**
 * Money-first KDP / ebook-platform shortlist (~20).
 * Only quality-screened books (structural gate + readable length + cover).
 * High-intent how-to ranked above fiction for $ per sale; fiction ranked for organic volume.
 *
 * Existing 40-book fiction pack stays in KDP_UPLOAD_NOW — this list is the priority order.
 */
import { getKdpListing } from "./kdpBookPack";

export type KdpMoneyBatchDate = "2026-12-12" | "2026-12-14";

export type KdpMoneyPriorityItem = {
  rank: number;
  /** Screen / shortlist date — batches stay separated in docs + packs */
  batchDate: KdpMoneyBatchDate;
  draftId: number;
  catalogId: number | null;
  title: string;
  /** Shorter title for storefronts if the draft title is stuffed */
  listingTitle?: string;
  subtitle?: string;
  genre: string;
  bucket: "high_intent" | "fiction";
  moneyWhy: string;
  /** Structural + readability screen (no paid LLM genre/dialogue) */
  qualityStatus: "passed_structural";
  words: number;
  suggestPriceEbook: string;
  suggestPricePaperback: string;
  author: string;
  description: string;
  categories: string[];
  keywords: [string, string, string, string, string, string, string];
  formats: "ebook" | "paperback" | "both";
  sexuallyExplicit: "No";
  primaryAudience: "Adult" | "Children";
  readingAgeFrom: number;
  readingAgeTo: number;
  language: "English";
  aiText: true;
  aiImages: boolean;
  drmSuggest: true;
  royaltyPlanEbook: "70%";
  /** Apple Books / Google Play / Kobo / D2D */
  bisacHints: string[];
  otherPlatformNotes: string[];
  preUploadRequirements: string[];
  /** Existing packaged folder under tmp/ if any */
  packFolder?: string;
  requiredDisclaimer: string | null;
};

function fromPack(
  rank: number,
  draftId: number,
  catalogId: number,
  opts: {
    bucket: "high_intent" | "fiction";
    moneyWhy: string;
    words: number;
    genre: string;
    packFolder?: string;
    listingTitle?: string;
    extraPreUpload?: string[];
    aiImages?: boolean;
    batchDate?: KdpMoneyBatchDate;
  },
): KdpMoneyPriorityItem {
  const listing = getKdpListing(catalogId);
  if (!listing) {
    throw new Error(`Missing KDP_PACK_BOOKS listing for catalogId ${catalogId}`);
  }
  return {
    rank,
    batchDate: opts.batchDate ?? "2026-12-12",
    draftId,
    catalogId,
    title: listing.title,
    listingTitle: opts.listingTitle,
    subtitle: listing.subtitle,
    genre: opts.genre,
    bucket: opts.bucket,
    moneyWhy: opts.moneyWhy,
    qualityStatus: "passed_structural",
    words: opts.words,
    suggestPriceEbook: listing.suggestPriceEbook,
    suggestPricePaperback: listing.suggestPricePaperback,
    author: listing.author,
    description: listing.description,
    categories: listing.categories.slice(0, 3),
    keywords: listing.keywords,
    formats: listing.formats,
    sexuallyExplicit: "No",
    primaryAudience: "Adult",
    readingAgeFrom: 18,
    readingAgeTo: 100,
    language: "English",
    aiText: true,
    aiImages: opts.aiImages ?? listing.aiGeneratedImages,
    drmSuggest: true,
    royaltyPlanEbook: "70%",
    bisacHints: listing.categories.map((c) => c.replace(/^Books > /, "").replace(/^Kindle Store > /, "")),
    otherPlatformNotes: [
      "Apple Books: title, subtitle, description, category, price, cover JPG, EPUB; disclose AI if asked",
      "Google Play Books: same core metadata + book samples; set list price in USD",
      "Kobo / Draft2Digital: BISAC categories (map from Amazon browse paths), 7–10 keywords, EPUB + cover",
      "ISBN: optional on KDP ebook; recommended if you use D2D/Ingram for wide distribution",
    ],
    preUploadRequirements: [
      ...listing.blockers,
      ...listing.warnings.map((w) => `Warning: ${w}`),
      ...(opts.extraPreUpload || []),
    ],
    packFolder: opts.packFolder,
    requiredDisclaimer: listing.requiredDisclaimer,
  };
}

function fictionFromExisting(
  rank: number,
  draftId: number,
  catalogId: number | null,
  title: string,
  opts: {
    moneyWhy: string;
    words: number;
    genre: string;
    packFolder: string;
    description: string;
    categories: string[];
    keywords: [string, string, string, string, string, string, string];
    subtitle?: string;
    listingTitle?: string;
    extraPreUpload?: string[];
    batchDate?: KdpMoneyBatchDate;
  },
): KdpMoneyPriorityItem {
  return {
    rank,
    batchDate: opts.batchDate ?? "2026-12-12",
    draftId,
    catalogId,
    title,
    listingTitle: opts.listingTitle,
    subtitle: opts.subtitle,
    genre: opts.genre,
    bucket: "fiction",
    moneyWhy: opts.moneyWhy,
    qualityStatus: "passed_structural",
    words: opts.words,
    suggestPriceEbook: "4.99",
    suggestPricePaperback: "14.99",
    author: "EbookGamez",
    description: opts.description,
    categories: opts.categories.slice(0, 3),
    keywords: opts.keywords,
    formats: "both",
    sexuallyExplicit: "No",
    primaryAudience: "Adult",
    readingAgeFrom: 18,
    readingAgeTo: 100,
    language: "English",
    aiText: true,
    aiImages: true,
    drmSuggest: true,
    royaltyPlanEbook: "70%",
    bisacHints: opts.categories.map((c) => c.replace(/^Books > /, "").replace(/^Kindle Store > /, "")),
    otherPlatformNotes: [
      "Apple Books / Google Play / Kobo: EPUB + front cover; adult fiction age band 18+",
      "Enroll KDP Select (KU) only if you want Amazon exclusivity for 90 days",
      "Wide (D2D): skip KDP Select; use same description + BISAC + keywords",
    ],
    preUploadRequirements: opts.extraPreUpload || [],
    packFolder: opts.packFolder,
    requiredDisclaimer: null,
  };
}

/**
 * Ranked by expected profit potential (price × intent for how-to; volume × tropes for fiction).
 * Quality-screened 2026-12-12. Does NOT replace KDP_UPLOAD_NOW — it prioritizes what to upload first.
 */
export const KDP_MONEY_PRIORITY: KdpMoneyPriorityItem[] = [
  // —— High-intent / high price (how-to) ——
  fromPack(1, 825, 730, {
    bucket: "high_intent",
    moneyWhy: "High-intent DIY/trade search; buyers pay $15–$30 for problem solvers",
    words: 50992,
    genre: "DIY / Trade",
    extraPreUpload: [
      "Paste requiredDisclaimer into manuscript front matter before EPUB export",
      "Licensed plumber skim recommended (liability)",
    ],
  }),
  fromPack(2, 823, 735, {
    bucket: "high_intent",
    moneyWhy: "Seasonal HVAC spikes + trade training buyers; strong willingness to pay",
    words: 51117,
    genre: "DIY / Trade",
    extraPreUpload: [
      "Paste requiredDisclaimer into manuscript front matter before EPUB export",
      "Keep refrigerant language educational / licensed-tech only",
    ],
  }),
  fromPack(3, 470, 370, {
    bucket: "high_intent",
    moneyWhy: "EV owners actively researching chargers/permits; evergreen 2025–2027 demand",
    words: 46914,
    genre: "DIY / Automotive",
    extraPreUpload: [
      "Verify rebate language says 'check your utility' (programs go stale)",
      "Paste requiredDisclaimer into front matter",
    ],
  }),
  fromPack(4, 468, 566, {
    bucket: "high_intent",
    moneyWhy: "Seller how-to converts on Amazon ads; clear ROI story for buyers",
    words: 40682,
    genre: "How-to / Business",
    extraPreUpload: ["Confirm illustration markers export into EPUB as real images"],
  }),
  fromPack(5, 512, 452, {
    bucket: "high_intent",
    moneyWhy: "Side-hustle / digital products niche; high search + Facebook/Amazon ad fit",
    words: 42576,
    genre: "How-to / Business",
    extraPreUpload: [
      "No earnings guarantees in description or manuscript",
      "Confirm illustration markers export into EPUB",
    ],
  }),
  fromPack(6, 301, 501, {
    bucket: "high_intent",
    moneyWhy: "High-protein meal prep is a durable Amazon cookbook niche",
    words: 43603,
    genre: "Cookbook",
    extraPreUpload: [
      "Kitchen-test recipes before claiming exact macros",
      "Food images must match recipes",
    ],
  }),
  fromPack(7, 353, 536, {
    bucket: "high_intent",
    moneyWhy: "Air fryer + Mediterranean is a high-volume cookbook search pair",
    words: 40954,
    genre: "Cookbook",
    listingTitle: "Air Fryer Mediterranean",
    extraPreUpload: [
      "Soften disease claims (heart-healthy / anti-inflammatory) unless sourced",
      "Kitchen-test cook times; note air-fryer variance",
    ],
  }),
  fromPack(8, 665, 666, {
    bucket: "high_intent",
    moneyWhy: "Beginner art instruction sells as paperback + ebook; project-based titles convert",
    words: 45119,
    genre: "Art instruction",
    extraPreUpload: [
      "Confirm each of the 30 projects has usable step visuals in the export (not caption-only)",
      "Paperback print art at 300 DPI",
    ],
  }),

  // —— Best fiction for organic / KU volume (already in upload-now packs) ——
  fictionFromExisting(9, 708, 711, "The Neighbor's Lie", {
    moneyWhy: "Domestic suspense = top Kindle demand genre; clean title + strong cover",
    words: 57250,
    genre: "Thriller",
    packFolder: "tmp/kdp-upload-now/05-the-neighbor-s-lie",
    description:
      "A domestic thriller about the perfect neighbor who knows too much. On a quiet street, a mother's ordinary life starts to tilt—polite conversations that don't add up, a garage that shouldn't feel like a threat, and a block party where every smile might be a performance. Tight, mounting dread for readers who love suburban suspense.",
    categories: [
      "Books > Mystery, Thriller & Suspense > Thrillers",
      "Books > Mystery, Thriller & Suspense > Mystery",
      "Kindle Store > Kindle eBooks > Mystery, Thriller & Suspense",
    ],
    keywords: [
      "domestic suspense thriller",
      "neighbor psychological thriller",
      "suburban mystery novel",
      "women suspense fiction",
      "kindle thriller ebook",
      "page turner thriller",
      "complete thriller novel",
    ],
  }),
  fictionFromExisting(10, 630, 620, "A Carpenter's Quiet Promise", {
    moneyWhy: "Small-town / bookish romance searches are evergreen organic traffic",
    words: 85358,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/01-a-carpenter-s-quiet-promise",
    subtitle: "A Heartfelt Small-Town Love Story",
    description:
      "A big-city editor relocates to a small Vermont town to save her grandmother's failing bookshop. The stubborn local carpenter hired for renovations challenges every assumption she has about success, happiness, and where she truly belongs.",
    categories: [
      "Books > Romance > Contemporary",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
      "Books > Literature & Fiction > Genre Fiction",
    ],
    keywords: [
      "small town romance",
      "bookshop romance novel",
      "carpenter romance story",
      "contemporary romance ebook",
      "second chance love story",
      "heartfelt romance fiction",
      "kindle romance novel",
    ],
  }),
  fictionFromExisting(11, 711, null, "Love in Extra Innings", {
    moneyWhy: "Sports romance is a trope readers search by name",
    words: 78221,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/14-love-in-extra-innings",
    description:
      "A sports romance about second chances, late innings, and the kind of chemistry that doesn't care about the scoreboard. For readers who love baseball, banter, and an emotional HEA.",
    categories: [
      "Books > Romance > Sports",
      "Books > Romance > Contemporary",
      "Kindle Store > Kindle eBooks > Romance > Sports",
    ],
    keywords: [
      "sports romance novel",
      "baseball romance ebook",
      "athletes romance kindle",
      "contemporary sports romance",
      "second chance sports love",
      "romance page turner",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(12, 717, 712, "Readathon Rivals on Paper Street", {
    moneyWhy: "Bookish rivals-to-lovers + BookTok discovery potential",
    words: 83173,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/07-readathon-rivals-on-paper-street",
    description:
      "Rivals-to-lovers rom-com set around a community readathon: bookish banter, paper-street chemistry, and a slow-burn payoff for readers who love enemies-to-lovers energy with soft landing.",
    categories: [
      "Books > Romance > Romantic Comedy",
      "Books > Romance > Contemporary",
      "Kindle Store > Kindle eBooks > Romance > Romantic Comedy",
    ],
    keywords: [
      "rivals to lovers romance",
      "bookish rom com",
      "enemies to lovers ebook",
      "readathon romance novel",
      "contemporary romantic comedy",
      "booktok romance kindle",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(13, 629, 678, "Dancing in the Rain at Midnight: A Second-Chance Love Story", {
    moneyWhy: "Second-chance romance is one of the highest-volume romance searches",
    words: 78228,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/02-dancing-in-the-rain-at-midnight-a-second-chance-love",
    listingTitle: "Dancing in the Rain at Midnight",
    subtitle: "A Second-Chance Love Story",
    description:
      "A second-chance love story about midnight rain, unfinished goodbyes, and choosing each other again when it matters most.",
    categories: [
      "Books > Romance > Contemporary",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
      "Books > Romance > Clean & Wholesome",
    ],
    keywords: [
      "second chance romance",
      "contemporary love story",
      "midnight rain romance",
      "emotional romance ebook",
      "kindle romance novel",
      "reunion romance fiction",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(14, 634, null, "The Beekeeper's Secret: A Village Mystery", {
    moneyWhy: "Cozy/village mystery is one of indie publishing's strongest KU genres",
    words: 64595,
    genre: "Mystery",
    packFolder: "tmp/kdp-upload-now/19-the-beekeeper-s-secret-a-village-mystery",
    listingTitle: "The Beekeeper's Secret",
    subtitle: "A Village Mystery",
    description:
      "A cozy village mystery where honey, secrets, and small-town loyalties collide. Perfect for readers who love gentle whodunits with a sting in the clue trail.",
    categories: [
      "Books > Mystery, Thriller & Suspense > Mystery > Cozy",
      "Books > Mystery, Thriller & Suspense > Mystery",
      "Kindle Store > Kindle eBooks > Mystery, Thriller & Suspense > Mystery",
    ],
    keywords: [
      "cozy village mystery",
      "beekeeper mystery novel",
      "small town whodunit",
      "cozy mystery kindle",
      "amateur sleuth mystery",
      "gentle mystery ebook",
      "complete mystery novel",
    ],
  }),
  fictionFromExisting(15, 632, null, "The Cipher in the Clocktower: A Historical Whodunit", {
    moneyWhy: "Mystery demand + clear historical subgenre phrase in the title",
    words: 65124,
    genre: "Mystery",
    packFolder: "tmp/kdp-upload-now/18-the-cipher-in-the-clocktower-a-historical-whodunit",
    listingTitle: "The Cipher in the Clocktower",
    subtitle: "A Historical Whodunit",
    description:
      "A historical whodunit of codes, clocktowers, and a mystery that ticks toward a deadly deadline.",
    categories: [
      "Books > Mystery, Thriller & Suspense > Mystery > Historical",
      "Books > Mystery, Thriller & Suspense > Mystery",
      "Kindle Store > Kindle eBooks > Mystery, Thriller & Suspense",
    ],
    keywords: [
      "historical whodunit mystery",
      "clocktower cipher mystery",
      "historical mystery novel",
      "code breaking mystery",
      "kindle historical mystery",
      "amateur sleuth historical",
      "complete mystery novel",
    ],
  }),
  fictionFromExisting(
    16,
    282,
    null,
    "The Women Codebreakers of WWII A historical fiction thriller set inside Bletchle",
    {
      moneyWhy: "WWII women's historical fiction sells consistently across Amazon + KU",
      words: 75044,
      genre: "Historical Fiction",
      packFolder: "tmp/kdp-upload-now/26-the-women-codebreakers-of-wwii-a-historical-fiction-",
      listingTitle: "The Women Codebreakers of WWII",
      subtitle: "A Historical Fiction Thriller",
      extraPreUpload: [
        "SHORTEN TITLE on KDP form: use listingTitle + subtitle (stuffed draft title risks rejection)",
      ],
      description:
        "Inside the secret war of codes and consequence, a team of women risk everything to break what must be broken—and keep what must stay hidden. Historical fiction for readers of WWII intrigue and unsung heroines.",
      categories: [
        "Books > Literature & Fiction > Historical Fiction > World War II",
        "Books > Mystery, Thriller & Suspense > Thrillers > Historical",
        "Kindle Store > Kindle eBooks > Literature & Fiction > Historical Fiction",
      ],
      keywords: [
        "WWII women historical fiction",
        "codebreakers novel WWII",
        "Bletchley Park fiction",
        "historical thriller women",
        "world war 2 fiction",
        "women spies historical",
        "complete historical novel",
      ],
    },
  ),
  fictionFromExisting(17, 628, 616, "The Lighthouse Keeper's Promise: A Coastal Romance", {
    moneyWhy: "Setting-driven coastal romance; solid organic search terms",
    words: 80401,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/09-the-lighthouse-keeper-s-promise-a-coastal-romance",
    listingTitle: "The Lighthouse Keeper's Promise",
    subtitle: "A Coastal Romance",
    description:
      "A coastal romance about storms, second chances, and a lighthouse that keeps more than ships from the rocks.",
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Clean & Wholesome",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "coastal romance novel",
      "lighthouse romance ebook",
      "small town coastal love",
      "contemporary romance kindle",
      "seaside love story",
      "emotional romance fiction",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(18, 627, 656, "Letters Across the Lavender Fields: A Provence Love Story", {
    moneyWhy: "Escapist setting romance; strong with historical-romance keywords",
    words: 81261,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/08-letters-across-the-lavender-fields-a-provence-love-s",
    listingTitle: "Letters Across the Lavender Fields",
    subtitle: "A Provence Love Story",
    description:
      "A Provence love story told in letters, lavender, and the courage to choose a life that smells like summer.",
    categories: [
      "Books > Romance > Historical",
      "Books > Romance > Contemporary",
      "Kindle Store > Kindle eBooks > Romance",
    ],
    keywords: [
      "provence love story",
      "lavender fields romance",
      "epistolary romance novel",
      "european romance ebook",
      "escapist romance kindle",
      "historical romance feel",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(19, 707, null, "The Ember Bond", {
    moneyWhy: "Best fantasy pick next to romantasy / dragon-bond trend",
    words: 84576,
    genre: "Fantasy",
    packFolder: "tmp/kdp-upload-now/32-the-ember-bond",
    description:
      "A fantasy of dragon bonds, found family, and fire that answers only to the heart brave enough to claim it.",
    categories: [
      "Books > Science Fiction & Fantasy > Fantasy > Dragons & Mythical Creatures",
      "Books > Science Fiction & Fantasy > Fantasy > Epic",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
    ],
    keywords: [
      "dragon bond fantasy",
      "romantasy dragon novel",
      "epic fantasy ebook",
      "dragon rider fantasy",
      "kindle fantasy novel",
      "mythical creatures fantasy",
      "complete fantasy novel",
    ],
  }),
  fictionFromExisting(20, 615, null, "Thornwood Academy: The Scholarship of Shadows", {
    moneyWhy: "Academy fantasy is a recognized Amazon search term with series potential",
    words: 84772,
    genre: "Fantasy",
    packFolder: "tmp/kdp-upload-now/33-thornwood-academy-the-scholarship-of-shadows",
    listingTitle: "Thornwood Academy",
    subtitle: "The Scholarship of Shadows",
    description:
      "A scholarship student enters Thornwood Academy and discovers that shadows keep score. Academy fantasy for readers who love magic schools, rivalry, and a mystery under the curriculum.",
    categories: [
      "Books > Science Fiction & Fantasy > Fantasy > New Adult & College",
      "Books > Science Fiction & Fantasy > Fantasy > Epic",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
    ],
    keywords: [
      "academy fantasy novel",
      "magic school fantasy",
      "scholarship of shadows",
      "young adult fantasy feel",
      "kindle academy fantasy",
      "rivalry magic school",
      "complete fantasy novel",
    ],
  }),

  // —— BATCH 2026-12-14 (ranks 21–40) — research: romance/romantasy → thriller → fantasy/sci-fi ——
  // Screen: tmp/kdp-money-priority/BATCH2-SCREEN-2026-12-14.txt (structural PASS + cover + ≥15k)
  fictionFromExisting(21, 212, 316, "Fated Threads", {
    batchDate: "2026-12-14",
    moneyWhy: "Romantasy / fantasy-romance — top 2026 ebook demand + BookTok discovery",
    words: 84172,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/10-fated-threads",
    description:
      "A romantasy of woven destinies, dangerous bargains, and a love that refuses the pattern fate assigned. For readers who want magic, longing, and a bond that rewrites the loom.",
    categories: [
      "Books > Romance > Fantasy",
      "Books > Science Fiction & Fantasy > Fantasy > Romantic",
      "Kindle Store > Kindle eBooks > Romance > Fantasy",
    ],
    keywords: [
      "romantasy fantasy romance",
      "fated mates romance ebook",
      "fantasy romance kindle",
      "magical destiny love story",
      "booktok romantasy novel",
      "complete fantasy romance",
      "enemies to lovers fantasy",
    ],
  }),
  fictionFromExisting(22, 613, null, "The Last Dragonbinder: Chronicles of the Ember Throne", {
    batchDate: "2026-12-14",
    moneyWhy: "Dragon fantasy / romantasy-adjacent — high search + series potential",
    words: 90064,
    genre: "Fantasy",
    packFolder: "tmp/kdp-upload-now/29-the-last-dragonbinder-chronicles-of-the-ember-throne",
    listingTitle: "The Last Dragonbinder",
    subtitle: "Chronicles of the Ember Throne",
    description:
      "The last dragonbinder inherits a dying bond and a throne that burns anyone who kneels too easily. Epic fantasy for readers of dragon contracts, found family, and fire that remembers.",
    categories: [
      "Books > Science Fiction & Fantasy > Fantasy > Dragons & Mythical Creatures",
      "Books > Science Fiction & Fantasy > Fantasy > Epic",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
    ],
    keywords: [
      "dragon binder fantasy",
      "dragon rider epic fantasy",
      "ember throne fantasy novel",
      "mythical creatures kindle",
      "romantasy adjacent fantasy",
      "complete dragon fantasy",
      "epic fantasy ebook",
    ],
  }),
  fictionFromExisting(23, 714, null, "The Midnight Librarian", {
    batchDate: "2026-12-14",
    moneyWhy: "Bookish fantasy — BookTok-friendly, library/magic searches",
    words: 87656,
    genre: "Fantasy",
    packFolder: "tmp/kdp-upload-now/31-the-midnight-librarian",
    description:
      "After midnight, the library opens doors that daylight never catalogs. A bookish fantasy of forbidden stacks, quiet courage, and stories that refuse to stay shelved.",
    categories: [
      "Books > Science Fiction & Fantasy > Fantasy > Contemporary",
      "Books > Science Fiction & Fantasy > Fantasy",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
    ],
    keywords: [
      "bookish fantasy novel",
      "midnight librarian fantasy",
      "magical library ebook",
      "booktok fantasy kindle",
      "contemporary fantasy romance feel",
      "library magic fantasy",
      "complete fantasy novel",
    ],
  }),
  fictionFromExisting(24, 254, null, "The Echo of Us", {
    batchDate: "2026-12-14",
    moneyWhy: "Emotional contemporary romance — high repeat-reader volume",
    words: 80308,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/13-the-echo-of-us",
    description:
      "A contemporary romance about the voices we keep and the ones we finally answer. Emotional, character-driven love for readers who want ache, hope, and a hard-won HEA.",
    categories: [
      "Books > Romance > Contemporary",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
      "Books > Literature & Fiction > Women's Fiction",
    ],
    keywords: [
      "emotional contemporary romance",
      "second chance love ebook",
      "kindle romance novel",
      "women fiction romance",
      "heartfelt romance fiction",
      "complete romance novel",
      "relationship drama romance",
    ],
  }),
  fictionFromExisting(25, 106, 251, "Time Traveler's Heart: A Love Story Across Centuries", {
    batchDate: "2026-12-14",
    moneyWhy: "Time-travel romance — searchable trope with binge readers",
    words: 78435,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/11-time-traveler-s-heart-a-love-story-across-centuries",
    listingTitle: "Time Traveler's Heart",
    subtitle: "A Love Story Across Centuries",
    description:
      "Love that refuses to stay in one century. A time-travel romance of impossible meetings, borrowed time, and a heart that keeps choosing the same person across eras.",
    categories: [
      "Books > Romance > Time Travel",
      "Books > Romance > Fantasy",
      "Kindle Store > Kindle eBooks > Romance > Time Travel",
    ],
    keywords: [
      "time travel romance",
      "love across centuries",
      "time traveler romance ebook",
      "fantasy romance kindle",
      "historical time travel love",
      "complete romance novel",
      "kindle time travel fiction",
    ],
  }),
  fictionFromExisting(26, 718, null, "The House on Briar Lane", {
    batchDate: "2026-12-14",
    moneyWhy: "Contemporary romance with strong place/title searchability",
    words: 77646,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/12-the-house-on-briar-lane",
    description:
      "On Briar Lane, a house holds more than memories—and so does the person who never should have come back. Contemporary romance with small-town heat and emotional stakes.",
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Clean & Wholesome",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "small town romance",
      "house on briar lane",
      "contemporary romance ebook",
      "homecoming romance novel",
      "kindle romance fiction",
      "emotional love story",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(27, 28, null, "Forbidden Chemistry", {
    batchDate: "2026-12-14",
    moneyWhy: "Forbidden-love romance trope — durable Kindle search demand",
    words: 75782,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/15-forbidden-chemistry",
    description:
      "Attraction that breaks every rule they swore to keep. A forbidden-chemistry romance of sparks, secrets, and the cost of wanting what you shouldn't.",
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > New Adult & College",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "forbidden romance novel",
      "forbidden chemistry romance",
      "contemporary steamy feel clean",
      "workplace romance adjacent",
      "kindle romance ebook",
      "opposites attract romance",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(28, 75, null, "Love Beyond Algorithms", {
    batchDate: "2026-12-14",
    moneyWhy: "Tech + romance crossover — contemporary search + fresh hook",
    words: 71262,
    genre: "Romance",
    packFolder: "tmp/kdp-upload-now/16-love-beyond-algorithms",
    description:
      "When matching software can't explain the spark, two people rewrite the rules that tried to quantify them. Contemporary romance for readers of tech, wit, and real connection.",
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Romantic Comedy",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "tech romance novel",
      "love beyond algorithms",
      "contemporary romantic comedy",
      "silicon valley romance feel",
      "kindle romance ebook",
      "smart romance fiction",
      "complete romance novel",
    ],
  }),
  fictionFromExisting(
    29,
    515,
    null,
    "Influencer Cult Wellness Retreat Mystery A Psychological Thriller About Social M",
    {
      batchDate: "2026-12-14",
      moneyWhy: "Psychological thriller + influencer/cult trope — 2025–26 demand",
      words: 64125,
      genre: "Thriller",
      packFolder: "tmp/kdp-upload-now/25-influencer-cult-wellness-retreat-mystery-a-psycholog",
      listingTitle: "Influencer Cult Wellness Retreat Mystery",
      subtitle: "A Psychological Thriller",
      extraPreUpload: [
        "SHORTEN TITLE on KDP/D2D: use listingTitle + subtitle (stuffed draft title risks rejection)",
      ],
      description:
        "A wellness retreat promises transformation. The influencers posting from paradise are lying—or worse. A psychological thriller about social masks, cult charisma, and the price of going viral.",
      categories: [
        "Books > Mystery, Thriller & Suspense > Thrillers > Psychological",
        "Books > Mystery, Thriller & Suspense > Thrillers > Suspense",
        "Kindle Store > Kindle eBooks > Mystery, Thriller & Suspense",
      ],
      keywords: [
        "influencer thriller novel",
        "wellness cult mystery",
        "psychological thriller ebook",
        "social media suspense",
        "retreat mystery thriller",
        "kindle psych thriller",
        "complete thriller novel",
      ],
    },
  ),
  fictionFromExisting(30, 635, 658, "The House That Remembers: A Gothic Horror Novel", {
    batchDate: "2026-12-14",
    moneyWhy: "Gothic horror / suspense — strong indie + KU crossover",
    words: 67188,
    genre: "Horror",
    packFolder: "tmp/kdp-upload-now/03-the-house-that-remembers-a-gothic-horror-novel",
    listingTitle: "The House That Remembers",
    subtitle: "A Gothic Horror Novel",
    description:
      "Some houses keep the past like a pulse. A gothic horror of memory, inheritance, and rooms that refuse to forget what was done inside them.",
    categories: [
      "Books > Mystery, Thriller & Suspense > Thrillers > Supernatural",
      "Books > Literature & Fiction > Horror > Gothic",
      "Kindle Store > Kindle eBooks > Literature & Fiction > Horror",
    ],
    keywords: [
      "gothic horror novel",
      "haunted house horror",
      "supernatural thriller ebook",
      "house that remembers",
      "kindle gothic horror",
      "psychological gothic fiction",
      "complete horror novel",
    ],
  }),
  fictionFromExisting(31, 640, 626, "The Memory Merchant: A Cyberpunk Noir", {
    batchDate: "2026-12-14",
    moneyWhy: "Cyberpunk noir — loyal indie sci-fi readership",
    words: 79930,
    genre: "Science Fiction",
    packFolder: "tmp/kdp-upload-now/04-the-memory-merchant-a-cyberpunk-noir",
    listingTitle: "The Memory Merchant",
    subtitle: "A Cyberpunk Noir",
    description:
      "Stolen memories. Deadly contracts. In a city that sells the past, a memory merchant learns some clients never want the truth returned.",
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction > Cyberpunk",
      "Books > Mystery, Thriller & Suspense > Thrillers > Technothrillers",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
    ],
    keywords: [
      "cyberpunk noir novel",
      "memory merchant scifi",
      "technothriller ebook",
      "neon noir science fiction",
      "kindle cyberpunk fiction",
      "near future thriller",
      "complete scifi novel",
    ],
  }),
  fictionFromExisting(32, 709, 713, "The Last Upload", {
    batchDate: "2026-12-14",
    moneyWhy: "Near-future tech thriller — sci-fi + suspense crossover sales",
    words: 66291,
    genre: "Science Fiction",
    packFolder: "tmp/kdp-upload-now/06-the-last-upload",
    subtitle: "A Near-Future Science Fiction Thriller",
    description:
      "One upload away from immortality—or erasure. A near-future thriller about digital afterlives, corporate gods, and the last version of you that still feels human.",
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction > Cyberpunk",
      "Books > Mystery, Thriller & Suspense > Thrillers > Technothrillers",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
    ],
    keywords: [
      "near future thriller",
      "the last upload scifi",
      "technothriller kindle",
      "digital immortality fiction",
      "cyberpunk thriller ebook",
      "complete science fiction",
      "mind upload novel",
    ],
  }),
  fictionFromExisting(33, 639, 590, "The Last Transmission from Colony Seven: A Deep Space Mystery", {
    batchDate: "2026-12-14",
    moneyWhy: "Space mystery — mystery readers + sci-fi binge crossover",
    words: 79945,
    genre: "Science Fiction",
    packFolder: "tmp/kdp-upload-now/17-the-last-transmission-from-colony-seven-a-deep-space",
    listingTitle: "The Last Transmission from Colony Seven",
    subtitle: "A Deep Space Mystery",
    description:
      "Colony Seven went silent. The last transmission shouldn't exist—and neither should what answered it. A deep-space mystery for readers who want dread between the stars.",
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction > Space Opera",
      "Books > Mystery, Thriller & Suspense > Mystery",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
    ],
    keywords: [
      "deep space mystery",
      "colony seven scifi",
      "space opera mystery",
      "science fiction thriller",
      "kindle space mystery",
      "first contact dread",
      "complete scifi novel",
    ],
  }),
  fictionFromExisting(34, 716, 710, "Afterlight: The Astronaut Who Brought Back the Missing Sky", {
    batchDate: "2026-12-14",
    moneyWhy: "Emotional sci-fi — discovery + literary crossover potential",
    words: 77507,
    genre: "Science Fiction",
    packFolder: "tmp/kdp-upload-now/27-afterlight-the-astronaut-who-brought-back-the-missin",
    listingTitle: "Afterlight",
    subtitle: "The Astronaut Who Brought Back the Missing Sky",
    description:
      "An astronaut returns with a sky the world forgot how to see. Emotional science fiction about grief, wonder, and the light we carry home.",
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction > Adventure",
      "Books > Literature & Fiction > Literary",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
    ],
    keywords: [
      "emotional science fiction",
      "afterlight astronaut novel",
      "literary scifi ebook",
      "space return story",
      "kindle science fiction",
      "hopeful scifi fiction",
      "complete scifi novel",
    ],
  }),
  fictionFromExisting(35, 637, null, "Harvest Moon Rising: Folk Horror of the American Heartland", {
    batchDate: "2026-12-14",
    moneyWhy: "Folk horror niche — steady indie demand, seasonal spikes",
    words: 69480,
    genre: "Horror",
    packFolder: "tmp/kdp-upload-now/20-harvest-moon-rising-folk-horror-of-the-american-hear",
    listingTitle: "Harvest Moon Rising",
    subtitle: "Folk Horror of the American Heartland",
    description:
      "Under a harvest moon, the heartland keeps older bargains than the church admits. Folk horror for readers who like corn, covenant, and dread that grows roots.",
    categories: [
      "Books > Literature & Fiction > Horror > Occult",
      "Books > Mystery, Thriller & Suspense > Thrillers > Supernatural",
      "Kindle Store > Kindle eBooks > Literature & Fiction > Horror",
    ],
    keywords: [
      "folk horror novel",
      "harvest moon horror",
      "american heartland horror",
      "occult rural thriller",
      "kindle folk horror",
      "supernatural horror ebook",
      "complete horror novel",
    ],
  }),
  fictionFromExisting(36, 638, null, "The Dollmaker's Workshop: A Psychological Horror Story", {
    batchDate: "2026-12-14",
    moneyWhy: "Psychological horror — strong KU/page-turner niche",
    words: 65493,
    genre: "Horror",
    packFolder: "tmp/kdp-upload-now/21-the-dollmaker-s-workshop-a-psychological-horror-stor",
    listingTitle: "The Dollmaker's Workshop",
    subtitle: "A Psychological Horror Story",
    description:
      "In the dollmaker's workshop, every face is almost human—and almost listening. Psychological horror for readers who fear craftsmanship with a smile.",
    categories: [
      "Books > Literature & Fiction > Horror > Psychological",
      "Books > Mystery, Thriller & Suspense > Thrillers > Psychological",
      "Kindle Store > Kindle eBooks > Literature & Fiction > Horror",
    ],
    keywords: [
      "psychological horror novel",
      "dollmaker horror ebook",
      "creepy doll thriller",
      "kindle psychological horror",
      "workshop horror fiction",
      "uncanny horror story",
      "complete horror novel",
    ],
  }),
  fictionFromExisting(37, 712, null, "Secrets of Hollowmere Hall", {
    batchDate: "2026-12-14",
    moneyWhy: "Gothic / haunted-hall searches — mystery-horror crossover",
    words: 64818,
    genre: "Horror",
    packFolder: "tmp/kdp-upload-now/22-secrets-of-hollowmere-hall",
    description:
      "Hollowmere Hall opens its doors to heirs, guests, and anyone foolish enough to ask what the portraits know. Gothic suspense with secrets that prefer the dark.",
    categories: [
      "Books > Literature & Fiction > Horror > Gothic",
      "Books > Mystery, Thriller & Suspense > Mystery",
      "Kindle Store > Kindle eBooks > Literature & Fiction > Horror",
    ],
    keywords: [
      "gothic mystery novel",
      "hollowmere hall horror",
      "haunted manor suspense",
      "kindle gothic fiction",
      "secrets of the hall",
      "atmospheric horror ebook",
      "complete horror novel",
    ],
  }),
  fictionFromExisting(38, 612, null, "The Cartographer of Forgotten Realms: A High Fantasy Epic", {
    batchDate: "2026-12-14",
    moneyWhy: "Epic fantasy map/quest hook — series potential",
    words: 95939,
    genre: "Fantasy",
    packFolder: "tmp/kdp-upload-now/28-the-cartographer-of-forgotten-realms-a-high-fantasy-",
    listingTitle: "The Cartographer of Forgotten Realms",
    subtitle: "A High Fantasy Epic",
    description:
      "Maps lie. The cartographer who can redraw forgotten realms learns that every border is a wound—and every blank space is a war waiting to be named.",
    categories: [
      "Books > Science Fiction & Fantasy > Fantasy > Epic",
      "Books > Science Fiction & Fantasy > Fantasy > Action & Adventure",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
    ],
    keywords: [
      "epic fantasy novel",
      "cartographer fantasy ebook",
      "high fantasy quest",
      "forgotten realms feel",
      "kindle epic fantasy",
      "map fantasy adventure",
      "complete fantasy novel",
    ],
  }),
  fictionFromExisting(39, 614, null, "The Weaver of Storms: A Tale of Elemental Magic and Rebellion", {
    batchDate: "2026-12-14",
    moneyWhy: "Elemental magic + rebellion — fantasy trope stack that converts",
    words: 89639,
    genre: "Fantasy",
    packFolder: "tmp/kdp-upload-now/30-the-weaver-of-storms-a-tale-of-elemental-magic-and-r",
    listingTitle: "The Weaver of Storms",
    subtitle: "A Tale of Elemental Magic and Rebellion",
    description:
      "Storms answer the weaver—and so do the rebels who need a sky that fights back. Elemental fantasy of weather, uprising, and power that refuses a leash.",
    categories: [
      "Books > Science Fiction & Fantasy > Fantasy > Epic",
      "Books > Science Fiction & Fantasy > Fantasy > Sword & Sorcery",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
    ],
    keywords: [
      "elemental fantasy novel",
      "weaver of storms fantasy",
      "magic rebellion ebook",
      "storm magic fantasy",
      "kindle epic fantasy",
      "sword and sorcery feel",
      "complete fantasy novel",
    ],
  }),
  fictionFromExisting(40, 262, null, "The Clockmaker's Heir", {
    batchDate: "2026-12-14",
    moneyWhy: "Heir + clockwork fantasy niche — distinctive search title",
    words: 86817,
    genre: "Fantasy",
    packFolder: "tmp/kdp-upload-now/35-the-clockmaker-s-heir",
    description:
      "Inheritance arrives as a ticking workshop and a clock that won't tell the truth. Fantasy for readers who love gears, heirs, and time that can be bargained with.",
    categories: [
      "Books > Science Fiction & Fantasy > Fantasy > Historical",
      "Books > Science Fiction & Fantasy > Fantasy > Epic",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Fantasy",
    ],
    keywords: [
      "clockmaker fantasy novel",
      "heir fantasy ebook",
      "clockwork fantasy kindle",
      "steampunk adjacent fantasy",
      "historical fantasy feel",
      "complete fantasy novel",
      "inheritance magic story",
    ],
  }),
];

/** Batch slices (same items as KDP_MONEY_PRIORITY, separated by screen date). */
export const KDP_MONEY_PRIORITY_BATCH_2026_12_12 = KDP_MONEY_PRIORITY.filter(
  (b) => b.batchDate === "2026-12-12",
);
export const KDP_MONEY_PRIORITY_BATCH_2026_12_14 = KDP_MONEY_PRIORITY.filter(
  (b) => b.batchDate === "2026-12-14",
);

/** High money potential but FAILED quality screen — do not upload yet */
export const KDP_MONEY_QUALITY_HOLD: Array<{
  draftId: number;
  catalogId: number | null;
  title: string;
  moneyWhy: string;
  qualityFail: string;
}> = [
  {
    draftId: 675,
    catalogId: 665,
    title: "The Complete Home Electrical Wiring Guide",
    moneyWhy: "Highest-intent DIY electrical — was #1 on the original money shortlist",
    qualityFail:
      "Structural gate FAIL: chapters 6–12 missing required illustrations; some underfilled pages. Fix art, then re-audit before KDP.",
  },
];

export function getMoneyPriorityByRank(rank: number): KdpMoneyPriorityItem | undefined {
  return KDP_MONEY_PRIORITY.find((b) => b.rank === rank);
}

/** Draft2Digital BISAC (1–3). Prefer these over Amazon browse paths. */
export function bisacForMoneyItem(b: KdpMoneyPriorityItem): string[] {
  const g = (b.genre || "").toLowerCase();
  const title = `${b.listingTitle || b.title} ${b.subtitle || ""}`.toLowerCase();

  if (g.includes("plumbing") || title.includes("plumbing")) {
    return [
      "HOM016000 — HOUSE & HOME / Do-It-Yourself / Plumbing",
      "TEC005000 — TECHNOLOGY & ENGINEERING / Construction / General",
      "REF015000 — REFERENCE / Handbooks & Manuals",
    ];
  }
  if (g.includes("hvac") || title.includes("hvac")) {
    return [
      "HOM016000 — HOUSE & HOME / Do-It-Yourself / General",
      "TEC005050 — TECHNOLOGY & ENGINEERING / Construction / Heating, Ventilation & Air Conditioning",
      "REF015000 — REFERENCE / Handbooks & Manuals",
    ];
  }
  if (g.includes("automotive") || title.includes("ev charging") || title.includes("ev ")) {
    return [
      "TRA001050 — TRANSPORTATION / Automotive / Repair & Maintenance",
      "HOM016000 — HOUSE & HOME / Do-It-Yourself / General",
      "TEC009000 — TECHNOLOGY & ENGINEERING / Engineering (General)",
    ];
  }
  if (g.includes("photography") || title.includes("product photography")) {
    return [
      "PHO023000 — PHOTOGRAPHY / Subjects & Themes / Fashion",
      "BUS090010 — BUSINESS & ECONOMICS / E-Commerce / Internet Marketing",
      "PHO011000 — PHOTOGRAPHY / Techniques / Digital",
    ];
  }
  if (g.includes("business") || title.includes("etsy") || title.includes("canva") || title.includes("digital products")) {
    return [
      "BUS090000 — BUSINESS & ECONOMICS / E-Commerce / General",
      "BUS025000 — BUSINESS & ECONOMICS / Entrepreneurship",
      "COM087000 — COMPUTERS / Desktop Applications / Design & Graphics",
    ];
  }
  if (g.includes("cookbook") || title.includes("meal prep") || title.includes("air fryer")) {
    return [
      "CKB000000 — COOKING / General",
      "CKB010000 — COOKING / Methods / Quick & Easy",
      "CKB039000 — COOKING / Health & Healing / General",
    ];
  }
  if (g.includes("art")) {
    return [
      "ART028000 — ART / Techniques / Watercolor Painting",
      "ART000000 — ART / General",
      "CRA046000 — CRAFTS & HOBBIES / Painting",
    ];
  }
  if (g.includes("horror") || title.includes("hollowmere") || title.includes("dollmaker") || title.includes("harvest moon") || title.includes("house that remembers")) {
    return [
      "FIC015000 — FICTION / Horror / General",
      "FIC015020 — FICTION / Horror / Gothic",
      "FIC031070 — FICTION / Thrillers / Supernatural",
    ];
  }
  if (g.includes("science fiction") || g.includes("sci-fi") || g.includes("scifi") || title.includes("memory merchant") || title.includes("last upload") || title.includes("afterlight") || title.includes("colony seven") || title.includes("transmission")) {
    return [
      "FIC028000 — FICTION / Science Fiction / General",
      "FIC028010 — FICTION / Science Fiction / Action & Adventure",
      "FIC028140 — FICTION / Science Fiction / Hard Science Fiction",
    ];
  }
  if (g.includes("thriller") || title.includes("neighbor") || title.includes("influencer")) {
    return [
      "FIC031080 — FICTION / Thrillers / Psychological",
      "FIC022000 — FICTION / Mystery & Detective / General",
      "FIC044000 — FICTION / Women",
    ];
  }
  if (g.includes("mystery") && (title.includes("historical") || title.includes("cipher") || title.includes("clocktower"))) {
    return [
      "FIC022060 — FICTION / Mystery & Detective / Historical",
      "FIC022000 — FICTION / Mystery & Detective / General",
      "FIC014000 — FICTION / Historical / General",
    ];
  }
  if (g.includes("mystery") || title.includes("beekeeper")) {
    return [
      "FIC022070 — FICTION / Mystery & Detective / Cozy",
      "FIC022000 — FICTION / Mystery & Detective / General",
      "FIC022040 — FICTION / Mystery & Detective / Women Sleuths",
    ];
  }
  if (g.includes("historical")) {
    return [
      "FIC014050 — FICTION / Historical / World War II",
      "FIC031020 — FICTION / Thrillers / Historical",
      "FIC014000 — FICTION / Historical / General",
    ];
  }
  if (g.includes("fantasy") && (title.includes("academy") || title.includes("thornwood"))) {
    return [
      "FIC009000 — FICTION / Fantasy / General",
      "FIC009070 — FICTION / Fantasy / Dark Fantasy",
      "FIC009010 — FICTION / Fantasy / Epic",
    ];
  }
  if (g.includes("fantasy") || title.includes("ember") || title.includes("dragon")) {
    return [
      "FIC009120 — FICTION / Fantasy / Dragons & Mythical Creatures",
      "FIC009000 — FICTION / Fantasy / General",
      "FIC009010 — FICTION / Fantasy / Epic",
    ];
  }
  if (g.includes("romance") && (title.includes("sports") || title.includes("innings") || title.includes("baseball"))) {
    return [
      "FIC027260 — FICTION / Romance / Sports",
      "FIC027020 — FICTION / Romance / Contemporary",
      "FIC027000 — FICTION / Romance / General",
    ];
  }
  if (g.includes("romance") && (title.includes("rival") || title.includes("readathon") || title.includes("rom com") || title.includes("comedy"))) {
    return [
      "FIC027250 — FICTION / Romance / Romantic Comedy",
      "FIC027020 — FICTION / Romance / Contemporary",
      "FIC027000 — FICTION / Romance / General",
    ];
  }
  if (g.includes("romance") && (title.includes("lavender") || title.includes("provence") || title.includes("historical"))) {
    return [
      "FIC027050 — FICTION / Romance / Historical / General",
      "FIC027020 — FICTION / Romance / Contemporary",
      "FIC027000 — FICTION / Romance / General",
    ];
  }
  if (g.includes("romance")) {
    return [
      "FIC027020 — FICTION / Romance / Contemporary",
      "FIC027000 — FICTION / Romance / General",
      "FIC027240 — FICTION / Romance / New Adult",
    ];
  }
  if (g.includes("diy") || g.includes("trade") || g.includes("how-to")) {
    return [
      "HOM016000 — HOUSE & HOME / Do-It-Yourself / General",
      "REF015000 — REFERENCE / Handbooks & Manuals",
      "TEC005000 — TECHNOLOGY & ENGINEERING / Construction / General",
    ];
  }
  return [
    "FIC000000 — FICTION / General",
    ...b.bisacHints.slice(0, 2).map((h) => `(map Amazon path) ${h}`),
  ].slice(0, 3);
}

/** D2D “Target Audience Age” radio on Create New Ebook. */
export function d2dTargetAudienceAgeChoice(b: KdpMoneyPriorityItem): {
  choice: "general" | "mature";
  pasteLine: string;
} {
  // How-to / instructional = general. Adult fiction (romance/thriller/horror/fantasy) = mature themes.
  if (b.bucket === "high_intent") {
    return {
      choice: "general",
      pasteLine:
        "SELECT: My book does NOT contain content inappropriate for minors. It is intended for a general audience.",
    };
  }
  return {
    choice: "mature",
    pasteLine:
      "SELECT: My book contains content that is inappropriate for minors. Contains mature language or themes, situations, or images inappropriate for those under 18.",
  };
}

/**
 * Paste sheet aligned to Draft2Digital “Create New Ebook” shared-metadata form.
 * Field order matches the D2D UI the user sees.
 */
export function formatMoneyPriorityD2dPaste(b: KdpMoneyPriorityItem): string {
  const title = b.listingTitle || b.title;
  const bisac = bisacForMoneyItem(b);
  const audience = d2dTargetAudienceAgeChoice(b);
  const bisacRoot = bisac[0]?.startsWith("FIC")
    ? "FICTION"
    : bisac[0]?.startsWith("JUV")
      ? "JUVENILE FICTION"
      : bisac[0]?.startsWith("YAF")
        ? "YOUNG ADULT FICTION"
        : "NONFICTION";

  return [
    `D2D CREATE NEW EBOOK — PASTE SHEET — Money #${b.rank}`,
    "================================================",
    `Batch: ${b.batchDate}  |  ${b.moneyWhy}`,
    "",
    "Do NOT enroll this title in KDP Select if you also distribute via D2D.",
    "",
    "======== CREATE NEW EBOOK (Shared Metadata) ========",
    "",
    "--- Front Cover Art ---",
    "I have front cover art: YES",
    "Upload file: UPLOAD-2-COVER.jpg",
    "Size: 1600×2560 JPG (meets D2D 1600×2400+ guidance)",
    "Must include Book Title on the art: YES (baked into cover)",
    "Do NOT upload a print wraparound here: FRONT ONLY",
    "",
    "--- Book Title* ---",
    title,
    b.subtitle ? `(Subtitle — if D2D asks later / description: ${b.subtitle})` : "(no subtitle field on this first screen)",
    "",
    "--- Series ---",
    "(leave blank — standalone)",
    "",
    "--- Publisher ---",
    "EbookGamez",
    "",
    "--- Author Name* ---",
    b.author,
    "(Prioritized Author Names: just this one unless you add co-authors)",
    "",
    "--- Language* ---",
    "English",
    "",
    "--- Volume Number ---",
    "(leave blank)",
    "",
    "--- Search Terms (Prioritized Search Terms) ---",
    "Add in this order (D2D search terms / tags):",
    ...b.keywords.map((k, i) => `${i + 1}. ${k}`),
    "",
    "--- Target Audience Age* ---",
    audience.pasteLine,
    `(Internal note: listing audience ${b.primaryAudience}, ages ${b.readingAgeFrom}–${b.readingAgeTo})`,
    "",
    "--- Filter BISACS* / Prioritized BISAC ---",
    `Start under: ${bisacRoot}`,
    "Add these in order (#1 = most important; drag to prioritize):",
    ...bisac.map((code, i) => `${i + 1}. ${code}`),
    "",
    "======== AFTER “Start eBook” (next screens) ========",
    "",
    "--- Manuscript ---",
    "UPLOAD-1-MANUSCRIPT.epub",
    "",
    "--- Description / blurb ---",
    b.description,
    "",
    "--- Price (when asked) ---",
    `Ebook list price: $${b.suggestPriceEbook} USD`,
    `Paperback (if you add print later): $${b.suggestPricePaperback} USD`,
    "",
    "--- ISBN ---",
    "Leave blank for free D2D ISBN (or use your own)",
    "",
    "--- AI disclosure (if asked) ---",
    b.aiImages
      ? "YES — AI-generated text + images (cover/illustrations)"
      : "YES — AI-generated text (disclose images if AI cover used)",
    "",
    "--- Channels (recommended) ---",
    "ON: Apple Books, Barnes & Noble, Kobo, Google Play Books, libraries if offered",
    "OFF: Amazon / Kindle on D2D if this title is already on KDP",
    "",
    b.requiredDisclaimer
      ? "--- NOTE ---\nFront-matter disclaimer required in manuscript (see KDP-PASTE-ALL.txt).\n"
      : "",
  ]
    .filter((x) => x != null)
    .join("\n");
}
