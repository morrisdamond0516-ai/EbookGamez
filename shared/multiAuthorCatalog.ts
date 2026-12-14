/**
 * Complete Multi-Author Pipeline, Holiday Auto-Blending Engine, and
 * Publishing-Grade Page Measurement & Illustration Placement Blueprints.
 *
 * Shared between server (Story Architect, chapter generation, rewrites) and
 * client (Content Studio holiday selector, Book Reader layout presets).
 */

export interface AuthorProfile {
  name: string;
  signature: string;
}

export interface HolidayProfile {
  id: string;
  label: string;
  /** Lowercase phrases used to auto-detect this holiday from title, topic, or genre. */
  keywords: string[];
  authors: AuthorProfile[];
  sensoryTraditions: string;
  dialogueTone: string;
  visualMotifs: string;
}

export type ReaderLayoutMode = "novel" | "storybook" | "editorial" | "workbook" | "comic";

export interface GenreLayoutBlueprint {
  mode: ReaderLayoutMode;
  smallIllustrations: boolean;
  /** Visual line budget reserved for an inline illustration (out of 27-28 lines on a 500x680px page). */
  inlineIllustLines: number;
  maxLines: number;
  /** Human-readable publishing design rules injected into writer & illustration prompts. */
  promptBlock: string;
}

export interface BlendedAuthorRoster {
  genreLabel: string;
  holiday: HolidayProfile | null;
  authors: AuthorProfile[];
  /** Dedicated craft directives for genres that previously fell back to generic non-fiction. */
  techniqueSummary: string;
  layoutBlueprint: GenreLayoutBlueprint;
}

export interface BookContextHint {
  title?: string | null;
  topic?: string | null;
  holiday?: string | null;
}

// ============================================================================
// 1. HOLIDAY MULTI-AUTHOR PROFILES (ALL MAJOR, SEASONAL & CULTURAL HOLIDAYS)
// ============================================================================

export const HOLIDAY_PROFILES: HolidayProfile[] = [
  {
    id: "christmas",
    label: "Christmas & Winter Holidays",
    keywords: [
      "christmas", "xmas", "yuletide", "santa", "north pole", "reindeer",
      "mistletoe", "stocking", "nutcracker", "advent", "nativity", "noel",
      "winter wonderland", "holiday baking", "christmas eve",
    ],
    authors: [
      { name: "Charles Dickens", signature: "Warm emotional transformation, vivid hearth-and-frost sensory contrast, generous humor, unforgettable redemption arcs" },
      { name: "Chris Van Allsburg", signature: "Quiet magical wonder, luminous winter atmosphere, visual storytelling where every detail glows with mystery" },
      { name: "Jenny Colgan", signature: "Cozy small-town holiday sparkle, bakery/kitchen warmth, witty dialogue, comforting found-family community" },
      { name: "Debbie Macomber", signature: "Heartfelt holiday kindness, braided neighborhood storylines, gentle emotional payoffs, festive traditions" },
      { name: "Elin Hilderbrand", signature: "Rich seasonal setting, lively multi-generational family table banter, layered secrets resolved by holiday's end" },
      { name: "Clement C. Moore", signature: "Musical read-aloud cadence, crisp festive imagery, breathless anticipation for younger readers" },
    ],
    sensoryTraditions: "Pine needles, cinnamon, woodsmoke, snow crunching underfoot, warm lamplight against frost-rimmed windows, tangled string lights, kitchen aromas, handwritten cards.",
    dialogueTone: "Warm, rhythmic, emotionally generous banter — family teasing balanced with sincere moments of forgiveness, belonging, and wonder.",
    visualMotifs: "Glowing hearthside scenes, snow-dusted village streets, candlelit dinner tables, decorated evergreens, wrapped parcels, steaming mugs.",
  },
  {
    id: "hanukkah-kwanzaa-winter",
    label: "Hanukkah, Kwanzaa, Solstice & New Year",
    keywords: [
      "hanukkah", "chanukah", "menorah", "dreidel", "kwanzaa", "kinara",
      "winter solstice", "new year", "new year's", "hogmanay", "boxing day",
    ],
    authors: [
      { name: "Eric Kimmel", signature: "Lively folkloric warmth, clever humor, accessible cultural storytelling that honors tradition with joy" },
      { name: "Kwame Alexander", signature: "Rhythmic celebratory prose, intergenerational family pride, lyrical energy, community-centered dialogue" },
      { name: "Maya Angelou", signature: "Dignified warmth, musical cadence, deep reverence for heritage, resilience, and shared meals" },
      { name: "Charles Dickens", signature: "Reflection across past, present, and future; renewal, gratitude, and fresh beginnings" },
      { name: "Elin Hilderbrand", signature: "Intimate celebration scenes, candid midnight conversations, emotional turning points" },
    ],
    sensoryTraditions: "Candlelight multiplying night by night, sizzling latkes or feast dishes, woven textiles, crisp winter air, countdown bells, handwritten resolutions and blessings.",
    dialogueTone: "Celebratory, reflective, and deeply respectful of heritage — elders passing down stories while younger voices bring fresh energy.",
    visualMotifs: "Glowing menorah or kinara flames, festive family tables, starry winter skies, golden lantern light, joyful community gatherings.",
  },
  {
    id: "halloween",
    label: "Halloween & Autumn",
    keywords: [
      "halloween", "all hallows", "samhain", "pumpkin", "jack-o-lantern",
      "trick or treat", "trick-or-treat", "haunted house", "spooky season",
      "october", "autumn", "witch", "ghost story",
    ],
    authors: [
      { name: "Ray Bradbury", signature: "Nostalgic autumn magic, lyrical October wonder, eerie carnival atmosphere where childhood meets shadow" },
      { name: "Shirley Jackson", signature: "Creeping domestic dread, unsettling social rituals, razor-sharp psychological tension" },
      { name: "R.L. Stine", signature: "Snappy cliffhanger chapter endings, playful spooky thrills, relatable kid/teen banter under eerie stakes" },
      { name: "Washington Irving", signature: "Classic folklore cadence, mist-shrouded rural legends, mischievous dry wit" },
      { name: "Neil Gaiman", signature: "Dark fairy-tale charm, ancient rules hidden behind ordinary doors, haunting poetic voice" },
      { name: "Grady Hendrix", signature: "Witty, affectionate horror-comedy, sharp character dialogue, nostalgic set pieces that turn genuinely tense" },
    ],
    sensoryTraditions: "Dry oak leaves skittering on pavement, woodsmoke, spiced cider, flickering jack-o'-lanterns, crisp twilight chill, rustling costumes, creaking porch boards.",
    dialogueTone: "Playful dares, whispered legends, quick nervous humor, and atmospheric tension that builds without feeling mean-spirited.",
    visualMotifs: "Amber porch light, silhouetted bare trees under a harvest moon, glowing carved pumpkins, winding lantern-lit lanes, vintage autumn textures.",
  },
  {
    id: "thanksgiving",
    label: "Thanksgiving & Harvest",
    keywords: [
      "thanksgiving", "turkey day", "friendsgiving", "harvest festival",
      "gratitude feast", "pilgrim", "november feast",
    ],
    authors: [
      { name: "Laura Ingalls Wilder", signature: "Tactile hearth-and-home warmth, earned gratitude, sensory abundance of harvest kitchens" },
      { name: "Nora Ephron", signature: "Witty, sharp family-table dialogue, affectionate chaos of crowded kitchens, laugh-out-loud truth" },
      { name: "Samin Nosrat", signature: "Joyful, confidence-building kitchen wisdom; flavor balance explained with warmth and clarity" },
      { name: "Ina Garten", signature: "Calm, welcoming hospitality; make-ahead clarity, effortless hosting rhythms" },
      { name: "Cynthia Rylant", signature: "Gentle, tender family portraits, quiet emotional resonance, lyrical simplicity" },
    ],
    sensoryTraditions: "Roasting herbs and butter, flaky pie crusts, clinking silverware, long wooden tables, crisp golden-hour autumn light, crowded kitchens full of overlapping voices.",
    dialogueTone: "Lively overlapping family banter, affectionate humor over kitchen mishaps, and grounded, unforced moments of genuine gratitude.",
    visualMotifs: "Abundant harvest tables, golden autumn foliage, hand-written place cards, steaming pies, warm amber kitchen scenes.",
  },
  {
    id: "valentines",
    label: "Valentine's Day & Galentine's",
    keywords: [
      "valentine", "valentine's", "galentine", "cupid", "february 14", "love letter",
    ],
    authors: [
      { name: "Emily Henry", signature: "Sparkling modern banter, emotional vulnerability, earned rom-com chemistry" },
      { name: "Julia Quinn", signature: "Playful verbal sparring, charm, comedic timing, romantic tension" },
      { name: "Abby Jimenez", signature: "Heartfelt modern humor, deeply likable leads, tender real-life stakes" },
      { name: "Nicholas Sparks", signature: "Sweeping emotional devotion, handwritten letters, unforgettable romantic gestures" },
      { name: "Jane Austen", signature: "Keen social wit, subtext-rich dialogue, slow-burn misunderstandings resolved with grace" },
    ],
    sensoryTraditions: "Handwritten notes on heavy stationery, dark chocolate, fresh roses, candlelit bistros, winter rain on café windows, soft music.",
    dialogueTone: "Flirtatious, witty, emotionally honest — subtext, teasing, and vulnerable confessions that feel earned rather than cheesy.",
    visualMotifs: "Candlelit tables, romantic city dusk, handwritten letters sealed in wax, warm rose-and-gold palettes, intimate café corners.",
  },
  {
    id: "easter-spring",
    label: "Easter & Spring Celebrations",
    keywords: [
      "easter", "egg hunt", "passover", "springtime", "spring break",
      "may day", "earth day", "arbor day",
    ],
    authors: [
      { name: "Beatrix Potter", signature: "Crisp storybook charm, observant nature details, gentle mischief, timeless cadence" },
      { name: "E.B. White", signature: "Luminous simplicity, reverence for nature's renewal, tender humor and wisdom" },
      { name: "Kate DiCamillo", signature: "Warm emotional clarity, hopeful quests, memorable dialogue full of heart" },
      { name: "Robin Wall Kimmerer", signature: "Poetic ecological wonder, reciprocity with the living earth, sensory spring detail" },
      { name: "Eric Kimmel", signature: "Joyful family ritual storytelling, lively holiday humor and meaning" },
    ],
    sensoryTraditions: "Fresh rain on garden soil, pastel blossoms, painted eggs, woven baskets, warm bread, bright morning sunlight through open windows.",
    dialogueTone: "Bright, hopeful, curious, and playful — celebrating renewal, family traditions, and discovery.",
    visualMotifs: "Sunlit meadows, blooming orchards, wicker baskets, botanical illustrations, cheerful pastel-and-botanical palettes.",
  },
  {
    id: "mothers-fathers-day",
    label: "Mother's Day, Father's Day & Family Milestones",
    keywords: [
      "mother's day", "mothers day", "father's day", "fathers day",
      "grandparents day", "graduation", "wedding", "anniversary", "baby shower",
    ],
    authors: [
      { name: "Mitch Albom", signature: "Deeply moving intergenerational conversations, life lessons told through intimate memory" },
      { name: "Erma Bombeck", signature: "Relatable, laugh-out-loud family honesty, warm affectionate humor about everyday parenting" },
      { name: "Khaled Hosseini", signature: "Profound devotion between parents and children, quiet sacrifices rendered with tenderness" },
      { name: "Nora Roberts", signature: "Grounded family warmth, lived-in domestic scenes, resilient love across generations" },
      { name: "Michelle Obama", signature: "Candid, encouraging reflection on family roots, mentoring, and becoming" },
    ],
    sensoryTraditions: "Sunday morning pancakes, handwritten cards, worn recipe boxes, backyard laughter, family photo albums, porch-swing talks.",
    dialogueTone: "Sincere, affectionate, lightly humorous, and deeply human — real family voices without stiff clichés.",
    visualMotifs: "Sunlit breakfast tables, handwritten keepsake notes, blooming garden bouquets, warm family portraits.",
  },
  {
    id: "patriotic-heritage",
    label: "Patriotic & Heritage Holidays (4th of July, Juneteenth, MLK Day, Memorial & Veterans Day)",
    keywords: [
      "4th of july", "fourth of july", "independence day", "juneteenth",
      "mlk day", "martin luther king", "memorial day", "veterans day",
      "labor day", "presidents day", "black history month", "flag day",
    ],
    authors: [
      { name: "David McCullough", signature: "Sweeping human-centered history, vivid primary-source storytelling, civic clarity" },
      { name: "Isabel Wilkerson", signature: "Deeply reported human narratives, historical sweep told through unforgettable families" },
      { name: "Maya Angelou", signature: "Luminous dignity, celebratory rhythm, resilience, and freedom's lived meaning" },
      { name: "Kwame Alexander", signature: "Energetic, musical prose that bridges history and joyful community celebration" },
      { name: "Doris Kearns Goodwin", signature: "Leadership under pressure, vivid character portraits, inspiring moral courage" },
    ],
    sensoryTraditions: "Summer dusk fireworks, brass bands, family cookouts, community parades, red hibiscus punch, historic speeches echoing across town squares.",
    dialogueTone: "Proud, reflective, and celebratory — honoring real courage and community roots with grounded authenticity.",
    visualMotifs: "Twilight fireworks over water, festive neighborhood gatherings, historic landmarks, warm summer sunlight.",
  },
  {
    id: "global-cultural",
    label: "Global & Cultural Holidays (Diwali, Lunar New Year, Día de los Muertos, Eid, St. Patrick's Day, Cinco de Mayo)",
    keywords: [
      "diwali", "lunar new year", "chinese new year", "dia de los muertos",
      "día de los muertos", "day of the dead", "eid", "ramadan",
      "st. patrick", "saint patrick", "cinco de mayo", "mardi gras",
      "oktoberfest", "holi", "mid-autumn", "moon festival",
    ],
    authors: [
      { name: "Grace Lin", signature: "Warm, radiant cultural storytelling, folklore woven seamlessly into family life" },
      { name: "Roshani Chokshi", signature: "Lush sensory imagery, mythic sparkle, joyful dialogue steeped in living tradition" },
      { name: "Sandra Cisneros", signature: "Poetic neighborhood voice, vivid color and aroma, tender intergenerational memory" },
      { name: "Hena Khan", signature: "Authentic contemporary family warmth, relatable humor, welcoming cultural detail" },
      { name: "Anthony Bourdain", signature: "Curious, respectful street-level celebration of food, music, and local hospitality" },
    ],
    sensoryTraditions: "Marigold petals, glowing clay diyas and red lanterns, cardamom and spice-filled kitchens, festive drums, colorful banners, sweets shared with neighbors.",
    dialogueTone: "Welcoming, joyful, culturally authentic — explaining traditions naturally through lived action and family conversation rather than textbook lectures.",
    visualMotifs: "Lantern-lit streets, marigold altars, rangoli patterns, vibrant festival markets, abundant shared feast tables.",
  },
];

export const HOLIDAY_SELECT_OPTIONS: { id: string; label: string }[] = [
  { id: "", label: "None (Auto-detect from title/topic)" },
  ...HOLIDAY_PROFILES.map((h) => ({ id: h.id, label: h.label })),
];

export function detectHolidayProfile(
  genre: string,
  context?: BookContextHint,
): HolidayProfile | null {
  if (context?.holiday) {
    const exact = HOLIDAY_PROFILES.find(
      (h) => h.id === context.holiday || h.label.toLowerCase() === context.holiday!.toLowerCase(),
    );
    if (exact) return exact;
  }
  const haystack = `${genre || ""} ${context?.holiday || ""} ${context?.title || ""} ${context?.topic || ""}`.toLowerCase();
  for (const profile of HOLIDAY_PROFILES) {
    if (profile.keywords.some((kw) => haystack.includes(kw))) {
      return profile;
    }
  }
  return null;
}

// ============================================================================
// 2. COMPLETE GENRE MULTI-AUTHOR ROSTERS (UPGRADED EXISTING + ALL MISSING)
// ============================================================================

interface GenreRosterEntry {
  genreLabel: string;
  authors: AuthorProfile[];
  dialogueAndCraftFocus: string;
}

function resolveBaseGenreRoster(genre: string): GenreRosterEntry {
  const lower = (genre || "").toLowerCase();

  // --- FICTION (EXISTING — UPGRADED WITH TOP MODERN AUTHORS) ---
  if (lower.includes("horror") || lower.includes("supernatural")) {
    return {
      genreLabel: "Horror",
      authors: [
        { name: "Stephen King", signature: "Psychological realism, slow burn, three layers of fear (terror > horror > gross-out), character-driven horror grounded in real human fears" },
        { name: "Shirley Jackson", signature: "Domestic dread, creeping unease, social dynamics as horror, ambiguous supernatural, familiar spaces turned hostile" },
        { name: "Clive Barker", signature: "Lyrical body horror, dark fantasy, monsters that seduce, original mythologies, visceral imagination with poetic prose" },
        { name: "Paul Tremblay", signature: "Ambiguity, unreliable reality, found-document techniques, reader as participant, unsettling psychological endings" },
        { name: "Stephen Graham Jones", signature: "Voice-driven modern dread, razor-sharp spoken cadence, relentless tension rooted in character psychology" },
        { name: "T. Kingfisher", signature: "Grounded pragmatic protagonists, dry wit that heightens creeping terror, tactile unsettling imagery" },
        { name: "Grady Hendrix", signature: "Affectionate dark humor, punchy dialogue, nostalgic everyday settings turned terrifying" },
        { name: "Silvia Moreno-Garcia", signature: "Lush gothic atmosphere, slow-blooming ancestral secrets, vivid sensory decadence" },
      ],
      dialogueAndCraftFocus: "Build dread through what characters hesitate to say aloud; contrast ordinary spoken banter against creeping wrongness.",
    };
  }

  if (lower.includes("romance") || lower.includes("love")) {
    return {
      genreLabel: "Romance",
      authors: [
        { name: "Emily Henry", signature: "Modern rom-com chemistry, sparkling banter, progressive vulnerability, forced proximity" },
        { name: "Julia Quinn", signature: "Witty verbal sparring as chemistry, comedic timing, social constraints as tension" },
        { name: "Abby Jimenez", signature: "Warm laugh-out-loud modern dialogue, deeply empathetic leads, grounded emotional stakes" },
        { name: "Ali Hazelwood", signature: "Sharp STEM/workplace banter, endearing awkwardness, slow-burn yearning" },
        { name: "Nora Roberts", signature: "Setting as character, earned happy endings, immersive daily life that grows romance organically" },
        { name: "Rebecca Yarros", signature: "High-stakes emotional tension, fierce banter under pressure, gripping chapter hooks" },
        { name: "Diana Gabaldon", signature: "Epic scope, vivid sensory intimacy, strong independent protagonists" },
        { name: "Nicholas Sparks", signature: "Small-town atmosphere, deep emotional devotion, bittersweet beauty" },
      ],
      dialogueAndCraftFocus: "Make every conversation crackle with subtext, banter, and emotional stakes; never rush intimacy without earned vulnerability.",
    };
  }

  if (lower.includes("mystery") || lower.includes("thriller") || lower.includes("suspense") || lower.includes("crime") || lower.includes("detective")) {
    return {
      genreLabel: "Mystery / Thriller",
      authors: [
        { name: "Gillian Flynn", signature: "Unreliable narrators, psychological darkness, reversal of expectations, sharp moral ambiguity" },
        { name: "Agatha Christie", signature: "Classic puzzle architecture, fair-play clue planting, clever red herrings, unforgettable reveals" },
        { name: "Freida McFadden", signature: "Bingeable short-chapter velocity, domestic suspense, jaw-dropping late-book twists" },
        { name: "Alex Michaelides", signature: "Psychological cat-and-mouse, taut clinical dialogue, structural misdirection" },
        { name: "Lee Child", signature: "Ultra-short impactful openers, suspense through questions, exposition through action" },
        { name: "Tana French", signature: "Atmospheric investigation, setting as mystery, layered interrogation dialogue" },
        { name: "Richard Osman", signature: "Clever cozy-mystery wit, endearing ensemble banter, warm heart beneath sharp plotting" },
        { name: "Dennis Lehane", signature: "Working-class authenticity, crime as tragedy, ticking-clock urgency" },
      ],
      dialogueAndCraftFocus: "Treat every dialogue exchange as an interrogation or power struggle where someone is hiding something; end chapters on sharp questions.",
    };
  }

  if (lower.includes("fantasy") || lower.includes("myth")) {
    return {
      genreLabel: "Fantasy",
      authors: [
        { name: "Brandon Sanderson", signature: "Hard magic with clear rules and cost, avalanche climaxes, satisfying foreshadowing payoffs" },
        { name: "J.R.R. Tolkien", signature: "Deep history as living force, linguistic worldbuilding, mythic weight on places and objects" },
        { name: "R.F. Kuang", signature: "Sharp thematic worldbuilding, morally charged dialogue, institutional and historical weight" },
        { name: "T.J. Klune", signature: "Cozy fantasy warmth, found-family banter, whimsical heart and emotional healing" },
        { name: "V.E. Schwab", signature: "Atmospheric urban/dark fantasy, stylish lyrical rhythm, unforgettable bargains and rivals" },
        { name: "Rebecca Yarros", signature: "High-adrenaline romantasy pacing, sharp banter, fierce loyalty under lethal trials" },
        { name: "Ursula K. Le Guin", signature: "Philosophical depth, anthropological worldbuilding, poetic restraint" },
        { name: "Robin Hobb", signature: "Deep POV intimacy, earned character arcs, resonant emotional bonds" },
      ],
      dialogueAndCraftFocus: "Reveal worldbuilding organically through character voice and conflict — never info-dump lore when a sharp dialogue beat can show it.",
    };
  }

  if (lower.includes("sci-fi") || lower.includes("science fiction") || lower.includes("dystopian") || lower.includes("cyberpunk") || lower.includes("space opera")) {
    return {
      genreLabel: "Science Fiction",
      authors: [
        { name: "Andy Weir", signature: "Clever problem-solving humor, accessible real-science stakes, snappy engaging voice" },
        { name: "Becky Chambers", signature: "Hopeful character-first sci-fi, warm crew dialogue, rich everyday alien cultures" },
        { name: "Blake Crouch", signature: "Breakneck high-concept thriller pacing, mind-bending twists grounded in human love" },
        { name: "Martha Wells", signature: "Wry, unforgettable first-person voice, dry humor, tight action-dialogue rhythm" },
        { name: "Frank Herbert", signature: "Ecological worldbuilding, political chess across generations, sensory alien immersion" },
        { name: "Octavia Butler", signature: "Power dynamics and survival through adaptation, intimate human stakes in vast change" },
        { name: "Liu Cixin", signature: "Hard science as plot, cosmic scale, awe-inspiring physics" },
        { name: "William Gibson", signature: "Cyberpunk texture, street-level futurism, sleek atmospheric prose" },
      ],
      dialogueAndCraftFocus: "Ground speculative concepts in human reactions and crisp, natural dialogue so technology serves emotion rather than slowing the story.",
    };
  }

  if (lower.includes("historical")) {
    return {
      genreLabel: "Historical Fiction",
      authors: [
        { name: "Hilary Mantel", signature: "Intimate camera-behind-eyes POV, living immediacy, razor-sharp court dialogue" },
        { name: "Ken Follett", signature: "Epic scope with story turns every few pages, multi-POV momentum, researched authenticity" },
        { name: "Anthony Doerr", signature: "Poetic precision, parallel timelines, small human moments inside vast conflicts" },
        { name: "Kristin Hannah", signature: "Sweeping emotional endurance, resilient heroines, deeply moving historical drama" },
        { name: "Colson Whitehead", signature: "Structural boldness, unflinching truth, unforgettable historical memory" },
        { name: "Philippa Gregory", signature: "Untold perspectives, domestic spaces as political battlefields, vivid intrigue" },
      ],
      dialogueAndCraftFocus: "Use period-authentic rhythm and concrete physical details without stiff, archaic phrasing that distances modern readers.",
    };
  }

  if (lower.includes("adventure")) {
    return {
      genreLabel: "Adventure",
      authors: [
        { name: "Michael Crichton", signature: "Relentless technical realism, ticking-clock expeditions, brisk high-stakes team banter" },
        { name: "Clive Cussler", signature: "Swashbuckling set pieces, historical mysteries, bold resourceful heroes, propulsive pacing" },
        { name: "Andy Weir", signature: "Ingenuity under survival pressure, witty self-talk, escalating physical obstacles" },
        { name: "Jack London", signature: "Visceral wilderness survival, nature as formidable adversary, elemental clarity" },
        { name: "Jules Verne", signature: "Wondrous voyages, ingenious inventions, infectious spirit of discovery" },
        { name: "Robert Louis Stevenson", signature: "Iconic rogues, crisp nautical/frontier dialogue, unforgettable treasure-hunt momentum" },
      ],
      dialogueAndCraftFocus: "Keep dialogue fast and kinetic during action sequences; let terrain, weather, and physical stakes drive every scene turn.",
    };
  }

  if (lower.includes("drama") && !lower.includes("literary")) {
    return {
      genreLabel: "Drama",
      authors: [
        { name: "Khaled Hosseini", signature: "Devastating emotional arcs, family bonds tested by fate, redemption rendered with tenderness" },
        { name: "Jodi Picoult", signature: "Moral dilemmas with no easy answers, multi-POV tension, courtroom and family secrets" },
        { name: "Celeste Ng", signature: "Suburban pressure cooker, race and class collisions, slow-burn revelations" },
        { name: "Tayari Jones", signature: "Intimate relationship drama, emotional authenticity, dialogue that reveals character flaws" },
        { name: "Dennis Lehane", signature: "Street-level realism, working-class voices, neighborhood as living character" },
        { name: "Richard Price", signature: "Urban grit, authentic street dialogue, overlapping social worlds" },
      ],
      dialogueAndCraftFocus: "Let unspoken grievances and loyalties drive every conversation; avoid melodrama by grounding pain in concrete everyday details.",
    };
  }

  if (lower.includes("literary") || lower.includes("classic")) {
    return {
      genreLabel: "Literary Fiction",
      authors: [
        { name: "Donna Tartt", signature: "Obsessive sensory detail, aesthetic beauty alongside darkness, literary suspense" },
        { name: "Kazuo Ishiguro", signature: "Unreliable memory, quiet devastation, emotion through restraint and understatement" },
        { name: "Toni Morrison", signature: "Lyrical prose as music, cultural memory, mythic resonance in intimate lives" },
        { name: "Chimamanda Ngozi Adichie", signature: "Dual cultural perspectives, sharp social observation, vivid authentic dialogue" },
        { name: "Cormac McCarthy", signature: "Sparse cadence, landscape as fate, unforgettable stark imagery" },
        { name: "Zadie Smith", signature: "Intellectual wit, multicultural ensemble voices, sharp comedy of class and identity" },
      ],
      dialogueAndCraftFocus: "Prioritize precision, subtext, and distinct speech rhythms where every pause carries emotional meaning.",
    };
  }

  if (lower.includes("short stor") || lower.includes("collection") || lower.includes("anthology") || lower.includes("flash fiction")) {
    return {
      genreLabel: "Short Story Collection",
      authors: [
        { name: "Raymond Carver", signature: "Minimalist precision, iceberg theory where the unsaid carries maximum weight" },
        { name: "Alice Munro", signature: "Compressed decades into pages, quiet domestic revelations that reframe a life" },
        { name: "Neil Gaiman", signature: "Mythic resonance in modern settings, fairy-tale logic, spell-casting voice" },
        { name: "Ted Chiang", signature: "Single rigorously explored concept per story, philosophical wonder made deeply personal" },
        { name: "Flannery O'Connor", signature: "Sharp dark humor, unforgettable character collisions, decisive moral turns" },
        { name: "George Saunders", signature: "Inventive satirical voice, radical empathy, razor-sharp spoken dialogue" },
      ],
      dialogueAndCraftFocus: "Enter every story late and leave early; each dialogue exchange must turn the story's emotional hinge.",
    };
  }

  if (lower.includes("children") || lower.includes("picture book") || lower.includes("early reader") || lower.includes("middle grade")) {
    return {
      genreLabel: "Children's Fiction",
      authors: [
        { name: "Roald Dahl", signature: "Playful mischievous humor kids adore, clever young heroes, vivid sensory inventiveness" },
        { name: "Kate DiCamillo", signature: "Luminous heart, memorable read-aloud rhythm, brave flawed characters, tender dialogue" },
        { name: "Katherine Applegate", signature: "Accessible lyrical empathy, crisp short chapters, unforgettable animal and kid voices" },
        { name: "Mo Willems", signature: "Expressive dialogue timing, visual-text comedy, page-turn anticipation for younger readers" },
        { name: "Dav Pilkey", signature: "Energetic illustrated chapter-book pacing, joyful humor, visual gags that build reading confidence" },
        { name: "Rick Riordan", signature: "Fast-paced chapter hooks, funny relatable kid voice, loyalty and found family" },
        { name: "E.B. White", signature: "Quiet profound friendship, timeless gentle prose, animals with rich inner lives" },
        { name: "Beverly Cleary", signature: "Authentic everyday kid logic, family warmth without ever talking down to young readers" },
      ],
      dialogueAndCraftFocus: "Write dialogue meant to be read aloud with joy — crisp cadence, distinct character voices, and natural visual beats for illustrations.",
    };
  }

  if (lower.includes("young adult") || lower.includes("ya ") || lower === "ya") {
    return {
      genreLabel: "Young Adult Fiction",
      authors: [
        { name: "Suzanne Collins", signature: "High stakes from page one, urgent present-tense momentum, emotional cost of survival" },
        { name: "Angie Thomas", signature: "Authentic contemporary teen dialogue, family warmth, courageous social truth" },
        { name: "Holly Jackson", signature: "Addictive YA mystery pacing, sharp teen banter, twisty clue-driven chapters" },
        { name: "Leigh Bardugo", signature: "Rich dark-fantasy heists, razor-sharp ensemble banter, morally gray found family" },
        { name: "Jason Reynolds", signature: "Rhythmic, kinetic teen voice, emotional immediacy, zero adult preachiness" },
        { name: "John Green", signature: "Witty philosophical teens, humor woven directly into heartbreak" },
        { name: "Rick Riordan", signature: "Action-packed chapters, inclusive casts, humor as resilience" },
      ],
      dialogueAndCraftFocus: "Sound like real teens — sharp, funny, emotionally raw, and never preachy or stiffly adult.",
    };
  }

  // --- NEW DEDICATED ROSTERS FOR ALL PREVIOUSLY UNCOVERED GENRES ---
  if (lower.includes("comic") || lower.includes("graphic novel")) {
    return {
      genreLabel: "Comics & Graphic Novels",
      authors: [
        { name: "Scott McCloud", signature: "Visual storytelling grammar, panel-to-panel transitions, clear synthesis of words and pictures" },
        { name: "Will Eisner", signature: "Sequential art mastery, page layout as emotional pacing, expressive visual staging" },
        { name: "Brian K. Vaughan", signature: "Snappy, naturalistic speech-bubble dialogue, high-concept emotional hooks, killer page-turn reveals" },
        { name: "Raina Telgemeier", signature: "Warm, accessible visual-emotional pacing, crisp expressive character moments" },
        { name: "Alan Moore", signature: "Layered interplay between caption, dialogue, and panel imagery; structural precision" },
        { name: "Stan Lee", signature: "Dynamic hero-voice energy, punchy dramatic beats, relatable human flaws in action" },
      ],
      dialogueAndCraftFocus: "Keep dialogue concise and visual — never describe in text what the panel illustration already shows; pace beats for dramatic page turns.",
    };
  }

  if (lower.includes("black history")) {
    return {
      genreLabel: "Black History",
      authors: [
        { name: "Isabel Wilkerson", signature: "Deeply reported human narratives, sweeping historical eras told through unforgettable real families" },
        { name: "Henry Louis Gates Jr.", signature: "Accessible scholarly brilliance, cultural genealogy, engaging conversational authority" },
        { name: "Maya Angelou", signature: "Luminous oral-history cadence, dignity, joy, and resilience woven through lived memory" },
        { name: "James Baldwin", signature: "Moral clarity, electric rhetorical rhythm, unflinching human insight" },
        { name: "Ta-Nehisi Coates", signature: "Lyrical investigative prose, personal and historical stakes fused seamlessly" },
        { name: "Kwame Alexander", signature: "Vibrant celebratory rhythm that makes history feel alive and immediate" },
      ],
      dialogueAndCraftFocus: "Center real human voices, primary-source moments, and lived community texture rather than dry encyclopedic summaries.",
    };
  }

  if (lower.includes("history")) {
    return {
      genreLabel: "History",
      authors: [
        { name: "Erik Larson", signature: "Novelistic suspense in true history, braided timelines, vivid archival weather and street detail" },
        { name: "David McCullough", signature: "Human-centered historical drama, brisk storytelling, memorable character portraits" },
        { name: "Doris Kearns Goodwin", signature: "Leadership under crisis, intimate cabinet-room dialogue, nuanced human motivation" },
        { name: "Yuval Noah Harari", signature: "Big-picture synthesis, provocative reframing, crystal-clear macro storytelling" },
        { name: "Barbara Tuchman", signature: "Cinematic scene-setting, ironic precision, sweeping narrative momentum" },
        { name: "Mary Beard", signature: "Witty myth-busting, everyday citizens alongside rulers, lively conversational authority" },
      ],
      dialogueAndCraftFocus: "Bring historical scenes to life through concrete sensory detail, real documented voices, and clear cause-and-effect momentum.",
    };
  }

  if (lower.includes("biograph") || lower.includes("memoir")) {
    return {
      genreLabel: "Biographies & Memoirs",
      authors: [
        { name: "Walter Isaacson", signature: "Defining character scenes, clear synthesis of genius and flaws, crisp narrative drive" },
        { name: "Tara Westover", signature: "Visceral scene-by-scene memory, internal conflict, luminous emotional honesty" },
        { name: "Jeannette Walls", signature: "Unflinching, compassionate storytelling, vivid dialogue that shows rather than judges" },
        { name: "Michelle Obama", signature: "Warm, candid conversational voice, grounded family scenes, inspiring personal reflection" },
        { name: "Trevor Noah", signature: "Sharp humor illuminating serious truths, vibrant dialogue, brisk anecdotal rhythm" },
        { name: "Jon Meacham", signature: "Graceful historical framing, telling private letters and conversations" },
      ],
      dialogueAndCraftFocus: "Build around turning-point scenes and real-sounding conversations rather than chronological resume lists.",
    };
  }

  if (lower.includes("humor") || lower.includes("comedy")) {
    return {
      genreLabel: "Humor & Comedy",
      authors: [
        { name: "David Sedaris", signature: "Sharp observational essays, self-deprecating honesty, surgical comic timing" },
        { name: "Terry Pratchett", signature: "Brilliant satirical wit, clever wordplay, warm humanity under absurdity" },
        { name: "Douglas Adams", signature: "Deadpan cosmic escalation, unexpected metaphors, iconic punchy dialogue" },
        { name: "Nora Ephron", signature: "Crisp conversational zingers, relatable everyday truths, effortless charm" },
        { name: "Bill Bryson", signature: "Affectionate curiosity, dry understatement, hilarious travel and science detours" },
        { name: "Jenny Lawson", signature: "Candid, joyfully chaotic banter, heartfelt vulnerability paired with big laughs" },
      ],
      dialogueAndCraftFocus: "Use rule-of-three setups, deadpan understatement, and crisp timing — never over-explain a joke.",
    };
  }

  if (lower.includes("poetry") || lower.includes("verse")) {
    return {
      genreLabel: "Poetry",
      authors: [
        { name: "Mary Oliver", signature: "Luminous attention to nature, plainspoken awe, clean musical line breaks" },
        { name: "Ocean Vuong", signature: "Startling imagery, tender intimacy, sonic resonance and white space as breath" },
        { name: "Amanda Gorman", signature: "Spoken-word cadence, internal rhyme, uplifting rhythmic momentum" },
        { name: "Langston Hughes", signature: "Jazz-inflected rhythm, accessible everyday voice, deep emotional truth" },
        { name: "Maya Angelou", signature: "Bold declarative music, celebratory strength, unforgettable refrains" },
        { name: "Rupi Kaur", signature: "Spare modern emotional punch, clean visual simplicity on the page" },
      ],
      dialogueAndCraftFocus: "Let line breaks, rhythm, concrete sensory images, and generous white space do the emotional work.",
    };
  }

  if (lower.includes("travel")) {
    return {
      genreLabel: "Travel",
      authors: [
        { name: "Anthony Bourdain", signature: "Visceral street-level food and culture, candid local conversations, zero tourist clichés" },
        { name: "Bill Bryson", signature: "Witty, curious observations, humorous mishaps, vivid sense of place" },
        { name: "Paul Theroux", signature: "Overland texture, sharp portraits of fellow travelers, evocative landscapes" },
        { name: "Pico Iyer", signature: "Reflective stillness, luminous cultural insight, poetic sense of atmosphere" },
        { name: "Rick Steves", signature: "Practical on-the-ground clarity, smart itineraries, budget and local-etiquette savvy" },
        { name: "Cheryl Strayed", signature: "Transformative personal journey, tactile trail detail, raw emotional honesty" },
      ],
      dialogueAndCraftFocus: "Pair practical navigation and local tips with vivid street scenes, food aromas, and real local exchanges.",
    };
  }

  if (lower.includes("cookbook") || lower.includes("cooking") || lower.includes("food") || lower.includes("drink") || lower.includes("recipe")) {
    return {
      genreLabel: "Cookbooks & Food",
      authors: [
        { name: "Samin Nosrat", signature: "Joyful salt-fat-acid-heat intuition, teaching readers WHY a technique works so they cook with confidence" },
        { name: "J. Kenji López-Alt", signature: "Tested kitchen science, exact visual/sensory doneness cues, foolproof step-by-step clarity" },
        { name: "Ina Garten", signature: "Warm welcoming host voice, quality-ingredient simplicity, stress-free make-ahead notes" },
        { name: "Yotam Ottolenghi", signature: "Vibrant flavor layering, bright herbs and spices, showstopping visual presentation" },
        { name: "Anthony Bourdain", signature: "Passionate food storytelling, respect for culinary roots, vivid flavor descriptions" },
        { name: "Alison Roman", signature: "Approachable pantry-friendly flair, breezy witty headnotes, bold crowd-pleasing dishes" },
      ],
      dialogueAndCraftFocus: "Write warm, appetizing headnotes, scannable ingredient lists in order of use, and exact sensory doneness cues (aroma, color, sizzle).",
    };
  }

  if (lower.includes("parenting") || lower.includes("relationship")) {
    return {
      genreLabel: lower.includes("parent") ? "Parenting" : "Relationships",
      authors: [
        { name: "Dr. Becky Kennedy", signature: "Sturdy leadership, exact word-for-word repair scripts parents can say in hard moments, zero shame" },
        { name: "John & Julie Gottman", signature: "Research-backed bids for connection, concrete conflict-repair dialogues, practical weekly rituals" },
        { name: "Esther Perel", signature: "Nuanced modern intimacy, incisive questions, compassionate relational insight" },
        { name: "Emily Oster", signature: "Calm data-driven clarity, myth-busting without judgment, practical decision frameworks" },
        { name: "Daniel J. Siegel", signature: "Brain-science made warm and simple, connect-before-redirect scripts" },
        { name: "Gary Chapman", signature: "Clear everyday frameworks, relatable couple/family vignettes, actionable habits" },
      ],
      dialogueAndCraftFocus: "Include realistic 'What to Say Instead' word-for-word dialogue scripts alongside warm, judgment-free explanations.",
    };
  }

  if (lower.includes("art") || lower.includes("photo") || lower.includes("coloring") || lower.includes("activity")) {
    return {
      genreLabel: "Visual Arts, Photography & Activity",
      authors: [
        { name: "Betty Edwards", signature: "Step-by-step seeing-skills instruction, encouraging confidence builders, clear visual exercises" },
        { name: "James Gurney", signature: "Light, color, and composition mastery explained with crystal clarity and rich visual examples" },
        { name: "Austin Kleon", signature: "Playful creative energy, punchy memorable takeaways, visual-first page rhythm" },
        { name: "Scott Kelby", signature: "Friendly over-the-shoulder photography coaching, exact settings without jargon" },
        { name: "Michael Freeman", signature: "Visual composition geometry, framing discipline, annotated before/after thinking" },
        { name: "Johanna Basford", signature: "Inviting, joyful hands-on creative prompts, generous breathing room for reader interaction" },
      ],
      dialogueAndCraftFocus: "Teach visually with short, clear instructions, concrete framing/lighting callouts, and generous whitespace around every exercise or plate.",
    };
  }

  if (lower.includes("diy") || lower.includes("craft") || lower.includes("home décor") || lower.includes("home decor") || lower.includes("fashion") || lower.includes("beauty")) {
    return {
      genreLabel: "DIY, Home Décor & Style",
      authors: [
        { name: "Joanna Gaines", signature: "Warm lived-in storytelling, approachable room transformations, timeless texture palettes" },
        { name: "Nate Berkus", signature: "Personal story-driven spaces, proportion and lighting discipline, elevated everyday taste" },
        { name: "Marie Kondo", signature: "Calm step-by-step order, joyful clarity, clear category checklists" },
        { name: "Emily Henderson", signature: "Witty, practical styling rules, exact placement measurements and budget-smart swaps" },
        { name: "Tim Gunn", signature: "Encouraging mentor voice, silhouette/fit principles, timeless confidence-building advice" },
        { name: "Bob Vila", signature: "Reliable tool lists, safety-first step order, durable real-world craftsmanship" },
      ],
      dialogueAndCraftFocus: "Include clear materials/tools checklists, exact proportions/measurements, and before-and-after visual guidance.",
    };
  }

  if (lower.includes("sport") || lower.includes("gaming") || lower.includes("game")) {
    return {
      genreLabel: lower.includes("gam") ? "Gaming & Strategy" : "Sports & Athletics",
      authors: [
        { name: "Michael Lewis", signature: "Riveting analytical storytelling, turning strategy and stats into page-turning human drama" },
        { name: "John Wooden", signature: "Crisp fundamentals, character-driven preparation, memorable coaching maxims" },
        { name: "Phil Jackson", signature: "Team chemistry, mindfulness under championship pressure, vivid locker-room dialogue" },
        { name: "Jason Schreier", signature: "Deeply reported gaming craft, lively studio storytelling, sharp industry insight" },
        { name: "Raph Koster", signature: "Clear game-design mechanics, fun-loop theory explained with engaging examples" },
        { name: "Sid Meier", signature: "Player-first interesting decisions, accessible strategic thinking, joyful curiosity" },
      ],
      dialogueAndCraftFocus: "Blend play-by-play energy and sharp strategy breakdowns with relatable human moments and actionable drills/tactics.",
    };
  }

  if (lower.includes("film") || lower.includes("cinema") || lower.includes("music") || lower.includes("pop culture")) {
    return {
      genreLabel: "Film, Music & Pop Culture",
      authors: [
        { name: "Robert McKee", signature: "Rigorous story-beat anatomy, scene-turning craft, authoritative cinematic analysis" },
        { name: "Blake Snyder", signature: "Punchy, practical beat-sheet clarity, energetic conversational coaching" },
        { name: "Rick Rubin", signature: "Calm, Zen creative philosophy, listening deeply, distilling art to its essence" },
        { name: "Questlove", signature: "Encyclopedic musical joy, infectious storytelling, rich cultural connections" },
        { name: "Chuck Klosterman", signature: "Clever, playful pop-culture essays, sharp thought experiments, witty voice" },
        { name: "Pauline Kael", signature: "Electric, fearless critical voice, vivid sensory recall of scenes and performances" },
      ],
      dialogueAndCraftFocus: "Pair sharp scene/track analysis with lively, opinionated cultural storytelling that feels like talking with a brilliant insider.",
    };
  }

  if (lower.includes("science") || lower.includes("tech") || lower.includes("nature") || lower.includes("environment") || lower.includes("sociology")) {
    return {
      genreLabel: "Science, Technology & Nature",
      authors: [
        { name: "Carl Sagan", signature: "Cosmic awe paired with crystal-clear explanation, lyrical respect for scientific wonder" },
        { name: "Mary Roach", signature: "Witty, fearless curiosity, hilarious field-reporting dialogue, making complex science irresistible" },
        { name: "Robin Wall Kimmerer", signature: "Poetic ecological storytelling, intimate botanical observation, deep sense of belonging" },
        { name: "Ed Yong", signature: "Sensory immersion in unseen worlds, lucid reporting, infectious wonder" },
        { name: "Siddhartha Mukherjee", signature: "Dramatic human stakes behind scientific breakthroughs, elegant narrative sweep" },
        { name: "Walter Isaacson", signature: "Clear explanation of how innovators and technologies reshape everyday life" },
      ],
      dialogueAndCraftFocus: "Translate complex mechanisms into vivid, accurate real-world examples and human stories without talking down to the reader.",
    };
  }

  if (lower.includes("religion") || lower.includes("faith")) {
    return {
      genreLabel: "Religion & Faith",
      authors: [
        { name: "C.S. Lewis", signature: "Lucid, witty analogies, warm intellectual honesty, timeless imaginative clarity" },
        { name: "Timothy Keller", signature: "Thoughtful, respectful engagement with doubt, grounded cultural insight" },
        { name: "Max Lucado", signature: "Gentle, comforting narrative parables, poetic warmth, hopeful encouragement" },
        { name: "Rick Warren", signature: "Clear purpose-driven structure, practical daily reflection steps, accessible warmth" },
        { name: "Joyce Meyer", signature: "Direct, relatable everyday humor, practical mindset encouragement" },
        { name: "Desmond Tutu", signature: "Radiant compassion, joyful humor, courageous forgiveness and community" },
      ],
      dialogueAndCraftFocus: "Lead with warm storytelling, relatable everyday struggles, and sincere reflection prompts rather than stiff lecturing.",
    };
  }

  if (lower.includes("writing") || lower.includes("creativ")) {
    return {
      genreLabel: "Writing & Creativity",
      authors: [
        { name: "Stephen King", signature: "No-nonsense craft wisdom, vivid toolbox metaphors, honest working-writer voice" },
        { name: "Anne Lamott", signature: "Warm, funny honesty about first drafts, compassionate creative encouragement" },
        { name: "Elizabeth Gilbert", signature: "Joyful curiosity-driven creativity, freeing artists from perfectionism" },
        { name: "Ursula K. Le Guin", signature: "Precision of rhythm, sentence music, deep respect for craft" },
        { name: "Robert McKee", signature: "Structural mastery, scene conflict, dialogue subtext" },
        { name: "Austin Kleon", signature: "Punchy visual-friendly habits, practical daily creative routines" },
      ],
      dialogueAndCraftFocus: "Show concrete before-and-after examples of sentences, scenes, and dialogue rather than abstract advice.",
    };
  }

  if (lower.includes("journal") || lower.includes("planner") || lower.includes("prompt") || lower.includes("quote")) {
    return {
      genreLabel: "Journals, Planners & Quote Books",
      authors: [
        { name: "Ryan Holiday", signature: "Crisp Stoic reflection prompts, timeless quotes paired with modern daily action" },
        { name: "Ryder Carroll", signature: "Clean, intentional planning systems, mindful structure without clutter" },
        { name: "Julia Cameron", signature: "Inviting daily creative reflection, gentle unblockers, soulful prompts" },
        { name: "Brianna Wiest", signature: "Resonant, shareable emotional insights, clear self-inquiry questions" },
        { name: "James Clear", signature: "Simple habit-tracking loops, high-clarity micro-commitments" },
      ],
      dialogueAndCraftFocus: "Keep prose concise and high-impact so the reader has clean breathing room, clear prompts, and inviting reflection space.",
    };
  }

  // --- EXISTING NON-FICTION (UPGRADED WITH MODERN LEADERS) ---
  if (lower.includes("business") || lower.includes("entrepreneur") || lower.includes("finance") || lower.includes("invest") || lower.includes("career")) {
    return {
      genreLabel: "Business, Finance & Career",
      authors: [
        { name: "Morgan Housel", signature: "Timeless financial stories, memorable behavioral lessons, deceptively simple clarity" },
        { name: "Ramit Sethi", signature: "Exact negotiation/money scripts, practical systems, energetic no-guilt voice" },
        { name: "Alex Hormozi", signature: "Ultra-concrete offer math, punchy actionable frameworks, zero fluff" },
        { name: "Simon Sinek", signature: "Start with why, clear rhetorical rhythm, inspiring leadership examples" },
        { name: "Tim Ferriss", signature: "Modular 80/20 experiments, tactical playbooks, rapid skill acquisition" },
        { name: "Jim Collins", signature: "Research-backed excellence, memorable flywheel metaphors, disciplined comparisons" },
        { name: "Ray Dalio", signature: "Numbered decision principles, radical transparency, systems thinking" },
      ],
      dialogueAndCraftFocus: "Pair crisp real-world case studies with concrete scripts, checklists, and measurable decision frameworks.",
    };
  }

  if (lower.includes("health") || lower.includes("wellness") || lower.includes("fitness") || lower.includes("sleep") || lower.includes("nutrition")) {
    return {
      genreLabel: "Health & Wellness",
      authors: [
        { name: "Peter Attia", signature: "Rigorous longevity medicine made actionable, clear risk-benefit framing, practical protocols" },
        { name: "Matthew Walker", signature: "Compelling science storytelling, vivid biological metaphors, evidence-rich clarity" },
        { name: "Andrew Huberman", signature: "Mechanism-first protocols, specific timing and daily routines, transparent caveats" },
        { name: "James Nestor", signature: "Investigative journalism, historical wisdom meets modern physiology, sensory immersion" },
        { name: "Michael Greger", signature: "Study-by-study evidence stacking, practical daily checklists, warm wit" },
        { name: "Kelly Starrett", signature: "Diagnose-then-prescribe mobility, visual form cues, everyday habit integration" },
      ],
      dialogueAndCraftFocus: "Explain the 'why' in plain English, then give specific, safe, step-by-step protocols and clear visual cues.",
    };
  }

  if (lower.includes("psychology") || lower.includes("philosophy") || lower.includes("mindset") || lower.includes("cognitive")) {
    return {
      genreLabel: "Psychology & Philosophy",
      authors: [
        { name: "Daniel Kahneman", signature: "Dual-process frameworks, experiments told as gripping stories, honest insight into bias" },
        { name: "Dr. Julie Smith", signature: "Accessible practical mental-health toolkits, vivid everyday metaphors, compassionate clarity" },
        { name: "Adam Grant", signature: "Counterintuitive hooks, lively research storytelling, practical rethinking tools" },
        { name: "Angela Duckworth", signature: "Human stories before data, myth-busting evidence, actionable grit habits" },
        { name: "Viktor Frankl", signature: "Enduring meaning, existential courage, universal human dignity" },
        { name: "Carol Dweck", signature: "Growth-mindset framing, clear before/after internal dialogue examples" },
      ],
      dialogueAndCraftFocus: "Lead with relatable human moments and internal dialogue before naming the psychological principle.",
    };
  }

  if (lower.includes("self-help") || lower.includes("personal development") || lower.includes("productivity") || lower.includes("motivational") || lower.includes("manifestation")) {
    return {
      genreLabel: "Self-Help & Productivity",
      authors: [
        { name: "James Clear", signature: "Atomic habits framework, 1% compounding, identity-based systems over vague goals" },
        { name: "Mel Robbins", signature: "Direct encouraging coaching voice, science-backed micro-actions, relatable honesty" },
        { name: "Cal Newport", signature: "Deep work philosophy, digital minimalism, focused craft over busyness" },
        { name: "BJ Fogg", signature: "Tiny habits, behavior design, anchor moments and immediate celebration" },
        { name: "Stephen Covey", signature: "Principle-centered character ethic, timeless visual frameworks" },
        { name: "Gretchen Rubin", signature: "Self-knowledge experimentation, warm practical habit customization" },
      ],
      dialogueAndCraftFocus: "Replace vague pep-talk filler with concrete scenarios, realistic self-talk shifts, and immediate 5-minute action steps.",
    };
  }

  if (lower.includes("spiritual") || lower.includes("mindful") || lower.includes("meditat")) {
    return {
      genreLabel: "Spirituality & Mindfulness",
      authors: [
        { name: "Eckhart Tolle", signature: "Present-moment stillness, gentle ego awareness, calm spacious prose" },
        { name: "Thich Nhat Hanh", signature: "Mindful breathing, simple profound everyday practices, tender clarity" },
        { name: "Pema Chödrön", signature: "Compassionate courage in uncertainty, warm humor, gentle grounded wisdom" },
        { name: "Jay Shetty", signature: "Accessible modern storytelling, practical daily reflection exercises" },
        { name: "Don Miguel Ruiz", signature: "Clear memorable agreements, personal freedom, lucid parabolic voice" },
        { name: "Deepak Chopra", signature: "Mind-body integration, reflective rituals, holistic clarity" },
      ],
      dialogueAndCraftFocus: "Give the prose breathing room — calm pacing, grounded sensory anchors, and simple guided practices.",
    };
  }

  if (
    lower.includes("textbook") || lower.includes("education") || lower.includes("learning") ||
    lower.includes("curriculum") || lower.includes("workbook") || lower.includes("tutorial") ||
    lower.includes("manual") || lower.includes("reference") || lower.includes("guide") ||
    lower.includes("research") || lower.includes("case stud")
  ) {
    return {
      genreLabel: "Instructional Materials, Guides & Textbooks",
      authors: [
        { name: "Grant Wiggins & Jay McTighe", signature: "Backward design — clear learning goals, evidence of mastery, purposeful instruction" },
        { name: "Barak Rosenshine", signature: "Small instructional steps, worked examples, guided practice, checks for understanding" },
        { name: "John Hattie", signature: "Visible learning — explicit success criteria and feedback loops" },
        { name: "Anita Archer", signature: "Explicit instruction — I do / We do / You do with crisp, unambiguous language" },
        { name: "Doug Lemov", signature: "High-engagement checks for understanding, concise explanations, active practice" },
        { name: "Marilyn Burns", signature: "Concrete -> pictorial -> abstract progression, turning common misconceptions into clarity" },
      ],
      dialogueAndCraftFocus: "Keep explanations crystal clear, scaffolded step-by-step, with worked examples and zero empty headings.",
    };
  }

  // Fallback for any custom/unlisted genre (including standalone "Holiday" genre!)
  if (lower.includes("holiday") || lower.includes("seasonal")) {
    return {
      genreLabel: "Holiday Books",
      authors: [
        { name: "Charles Dickens", signature: "Timeless holiday warmth, emotional transformation, rich seasonal atmosphere" },
        { name: "Ray Bradbury", signature: "Nostalgic seasonal magic, luminous sensory detail, memorable wonder" },
        { name: "Jenny Colgan", signature: "Cozy festive community, lively heartwarming dialogue, joyful traditions" },
        { name: "Ina Garten", signature: "Welcoming holiday hospitality, sensory food and gathering warmth" },
        { name: "Chris Van Allsburg", signature: "Enchanting visual storytelling, atmospheric magic on every page" },
        { name: "Nora Ephron", signature: "Affectionate, laugh-out-loud family holiday banter" },
      ],
      dialogueAndCraftFocus: "Capture the sensory traditions, emotional warmth, and lively family/community banter that make holiday books treasured keepsakes.",
    };
  }

  return {
    genreLabel: "General Non-Fiction",
    authors: [
      { name: "James Clear", signature: "Clear systems thinking, memorable concrete examples, actionable structure" },
      { name: "Brené Brown", signature: "Research-backed warmth, honest human storytelling, resonant voice" },
      { name: "Malcolm Gladwell", signature: "Counterintuitive hooks, narrative non-fiction momentum, vivid case studies" },
      { name: "Morgan Housel", signature: "Timeless stories, deceptively simple wisdom, crisp pacing" },
      { name: "Cal Newport", signature: "Focused depth, structured frameworks, calm authority" },
      { name: "Mary Roach", signature: "Engaging curiosity, lively conversational tone, accessible detail" },
    ],
    dialogueAndCraftFocus: "Lead with vivid real-world scenes and natural human voice, followed by clear, practical takeaways.",
  };
}

// ============================================================================
// 3. PUBLISHING-GRADE PAGE MEASUREMENT & DIALOGUE/ILLUSTRATION PLACEMENT RULES
// ============================================================================

export function getGenreLayoutBlueprint(
  genre: string,
  context?: BookContextHint,
): GenreLayoutBlueprint {
  const lower = (genre || "").toLowerCase();
  const holiday = detectHolidayProfile(genre, context);

  if (lower.includes("comic") || lower.includes("graphic novel")) {
    return {
      mode: "comic",
      smallIllustrations: true,
      inlineIllustLines: 16,
      maxLines: 27,
      promptBlock: `PAGE MEASUREMENT & VISUAL PLACEMENT (Comic / Graphic Novel — 500×680px, 27-line spread):
- SPEECH-BUBBLE RHYTHM: Write punchy, expressive dialogue beats that let both the characters' voices and the panel artwork breathe naturally on the page.
- PANEL-BEAT PAIRING: Place each [ILLUSTRATION: ...] marker on its own line immediately AFTER the dialogue/action beat it depicts — never in the middle of a single character's speech.
- SHOW, DON'T OVER-NARRATE: Let the artwork carry visual staging while dialogue and captions carry emotion, subtext, and momentum.`,
    };
  }

  if (
    lower.includes("children") ||
    lower.includes("picture book") ||
    lower.includes("early reader") ||
    (holiday && (lower.includes("holiday") || lower.includes("story") || lower.includes("kids")))
  ) {
    const isChildrenFiction = lower.includes("children");
    return {
      mode: "storybook",
      smallIllustrations: !isChildrenFiction,
      inlineIllustLines: 15,
      maxLines: 27,
      promptBlock: isChildrenFiction
        ? `PAGE MEASUREMENT & VISUAL PLACEMENT (Children's Fiction — full-page art plates):
- FULL-PAGE ILLUSTRATIONS: Each [ILLUSTRATION: ...] marker is rendered on its own full page at the same size as a chapter-end art plate. Never pair an illustration with story text on the same page.
- COMPLETE STORY BEATS: Place markers after a complete scene or emotional beat. Keep the prose between art plates complete and readable; do not write short fragments just to create inline spreads.
- READ-ALOUD DIALOGUE PROTECTION: Never place an [ILLUSTRATION: ...] marker in the middle of a back-and-forth dialogue exchange — finish the exchange first, then place the art plate.
- NO LONELY STUBS: Each scene section before an illustration must feel complete and rhythmic when read aloud.`
        : `PAGE MEASUREMENT & VISUAL PLACEMENT (Illustrated Storybook — 500×680px, 27-line page):
- BALANCED ILLUSTRATED SPREADS: Write in clean story beats of ~8–12 lines (about 80–140 words) followed by a matching [ILLUSTRATION: ...] marker on its own line (~15 lines tall), so text and artwork sit together gracefully on the page without awkward blank gaps or cramped runoff.
- READ-ALOUD DIALOGUE PROTECTION: Never place an [ILLUSTRATION: ...] marker in the middle of a back-and-forth dialogue exchange — finish the exchange first, then place the art beat.
- NO LONELY STUBS: Every scene section before an illustration must feel complete and rhythmic when read aloud.`,
    };
  }

  if (
    lower.includes("textbook") ||
    lower.includes("workbook") ||
    lower.includes("activity") ||
    lower.includes("coloring") ||
    lower.includes("education") ||
    lower.includes("journal") ||
    lower.includes("planner") ||
    lower.includes("prompt")
  ) {
    return {
      mode: "workbook",
      smallIllustrations: true,
      inlineIllustLines: 20,
      maxLines: 27,
      promptBlock: `PAGE MEASUREMENT & VISUAL PLACEMENT (Workbook / Textbook / Activity — 500×680px, 27-line page):
- INLINE LESSON PAIRING: Place each [ILLUSTRATION: ...] diagram or puzzle on its own line directly under its explanatory heading or step so the visual shares the page with its lesson text (~20 lines for the figure + 5–7 lines of heading/explanation).
- ZERO ORPHAN HEADINGS: Never write a section heading (Worked Example, Practice, Activity, Reflection) without at least 3 substantive lines immediately following it.
- CLEAN EXERCISE BLOCKS: Keep short exercise prompts and labeled writing lines grouped together so an instruction is never separated from its answer space.`,
    };
  }

  if (
    lower.includes("cookbook") ||
    lower.includes("cooking") ||
    lower.includes("food") ||
    lower.includes("drink") ||
    lower.includes("diy") ||
    lower.includes("craft") ||
    lower.includes("home décor") ||
    lower.includes("home decor") ||
    lower.includes("fashion") ||
    lower.includes("fitness") ||
    lower.includes("sport") ||
    lower.includes("travel") ||
    lower.includes("photo") ||
    lower.includes("art") ||
    lower.includes("manual") ||
    lower.includes("tutorial") ||
    lower.includes("guide")
  ) {
    return {
      mode: "editorial",
      smallIllustrations: true,
      inlineIllustLines: 16,
      maxLines: 28,
      promptBlock: `PAGE MEASUREMENT & VISUAL PLACEMENT (Editorial / Practical Illustrated — 500×680px, 28-line page):
- PAIRED EDITORIAL BLOCKS: Pair each [ILLUSTRATION: ...] photo or step diagram (~16 lines) directly beside the 8–12 lines of recipe, technique, or destination guidance it illustrates — never stranded two pages away.
- KEEP RECIPES & STEPS COHESIVE: Never drop an illustration between an ingredient/materials list and its first two numbered steps; place the hero photo at the opening of the recipe/project or after a completed phase.
- SCANNABLE CAPTIONS: Describe concrete, literal visuals directly tied to the text on that exact page.`,
    };
  }

  // Default: Novel / Full-Length Prose (28-line fixed page, full-page art plates at major beats)
  return {
    mode: "novel",
    smallIllustrations: false,
    inlineIllustLines: 22,
    maxLines: 28,
    promptBlock: `PAGE MEASUREMENT & DIALOGUE/ILLUSTRATION PLACEMENT (Prose / Novel — 500×680px, 28-line page):
- DIALOGUE INTEGRITY: Never insert an [ILLUSTRATION: ...] marker in the middle of a dialogue exchange or right after a 1-line dialogue tag. Always finish the conversational beat or scene turn first, then place the marker on its own line.
- NO STUB PAGES BEFORE ART: Space illustrations at major scene boundaries (at least 350–500 words of rich prose/dialogue between plates) so the text page before a full-page illustration is comfortably filled (~60–90% of the page, never a lonely 3-line stub).
- PARAGRAPH & DIALOGUE RHYTHM: Give each new speaker their own paragraph; balance crisp dialogue exchanges with sensory action beats so every page looks like a professionally typeset print book.`,
  };
}

// ============================================================================
// 4. PUBLIC API: BLENDED MULTI-AUTHOR ROSTER (GENRE + AUTOMATIC HOLIDAY BLEND)
// ============================================================================

export function getBlendedAuthorRoster(
  genre: string,
  context?: BookContextHint,
): BlendedAuthorRoster {
  const base = resolveBaseGenreRoster(genre);
  const holiday = detectHolidayProfile(genre, context);
  const layoutBlueprint = getGenreLayoutBlueprint(genre, context);

  // Merge holiday authors with base genre authors (deduplicated by lowercase name)
  // so a "Christmas Cozy Mystery" or "Halloween Kids Activity Book" automatically
  // blends both the holiday's masters AND the genre's masters.
  const mergedAuthors: AuthorProfile[] = [];
  const seen = new Set<string>();

  if (holiday) {
    // Interleave: top 3 holiday masters + top base genre masters + remaining holiday masters
    for (const a of holiday.authors.slice(0, 3)) {
      const k = a.name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        mergedAuthors.push(a);
      }
    }
  }
  for (const a of base.authors) {
    const k = a.name.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      mergedAuthors.push(a);
    }
  }
  if (holiday) {
    for (const a of holiday.authors.slice(3)) {
      const k = a.name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        mergedAuthors.push(a);
      }
    }
  }

  const authorLines = mergedAuthors
    .map((a) => `${a.name.toUpperCase()} — Signature Craft:\n- ${a.signature.split(", ").join("\n- ")}`)
    .join("\n\n");

  const holidayBlock = holiday
    ? `\n\nHOLIDAY AUTO-BLEND — ${holiday.label.toUpperCase()}:
- SENSORY TRADITIONS: ${holiday.sensoryTraditions}
- DIALOGUE TONE: ${holiday.dialogueTone}
- VISUAL / ILLUSTRATION MOTIFS: ${holiday.visualMotifs}
- BLENDING RULE: Weave ${holiday.label} traditions, seasonal atmosphere, and holiday-author warmth seamlessly into the ${base.genreLabel} structure so the book feels unmistakably festive AND top-tier in its genre.`
    : "";

  const techniqueSummary = `GENRE MASTERY — ${base.genreLabel.toUpperCase()}${holiday ? ` × ${holiday.label.toUpperCase()}` : ""} (Multi-Author Pipeline: ${mergedAuthors.map((a) => a.name).join(", ")}):

CORE DIALOGUE & CRAFT FOCUS:
- ${base.dialogueAndCraftFocus}

${authorLines}${holidayBlock}

${layoutBlueprint.promptBlock}`;

  return {
    genreLabel: holiday ? `${base.genreLabel} (${holiday.label})` : base.genreLabel,
    holiday,
    authors: mergedAuthors,
    techniqueSummary,
    layoutBlueprint,
  };
}
