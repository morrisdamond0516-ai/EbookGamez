/**
 * KDP listing metadata + export helpers for Amazon Kindle / paperback uploads.
 * Keywords: max 7 slots. Categories: browse paths Amazon sellers can pick.
 */

export type KdpListing = {
  catalogId: number;
  title: string;
  subtitle: string;
  author: string;
  description: string;
  /** Up to 3 Amazon browse category paths (pick 2–3 in KDP UI) */
  categories: string[];
  /** Exactly 7 keyword phrases (2–4 words each when possible) */
  keywords: [string, string, string, string, string, string, string];
  /** ebook | paperback | both */
  formats: "ebook" | "paperback" | "both";
  /** Suggested list price USD */
  suggestPriceEbook: string;
  suggestPricePaperback: string;
  /** AI disclosure required on KDP */
  aiGeneratedText: boolean;
  aiGeneratedImages: boolean;
  /** Hard blockers / must-fix before upload */
  blockers: string[];
  /** Soft warnings */
  warnings: string[];
  /** Disclaimer to paste into book front matter / description */
  requiredDisclaimer: string | null;
};

export const KDP_PACK_BOOKS: KdpListing[] = [
  {
    catalogId: 665,
    title: "The Complete Home Electrical Wiring Guide",
    subtitle: "Safe DIY from Outlets to Panels",
    author: "EbookGamez",
    description: `Learn home electrical wiring with clear, step-by-step guidance—from outlets and switches to panels and safety basics.

This practical DIY guide helps homeowners understand how household circuits work, plan safer projects, and know when to call a licensed electrician. Inside you’ll find:

• Safety-first rules, PPE, and hazard awareness
• Outlet, switch, and lighting basics explained in plain English
• Panel and breaker concepts without mysticism
• Checklists for common residential projects
• Guidance on codes, permits, and knowing your limits

Whether you are replacing a receptacle, planning a remodel, or simply want to understand your home’s electrical system, this guide is written for careful DIY readers who value clarity and caution.

IMPORTANT: This book is for educational purposes only. Electrical work can cause fire, injury, or death. Always follow local codes and hire a licensed electrician when required.`,
    categories: [
      "Books > Crafts, Hobbies & Home > How-to & Home Improvements > Do-It-Yourself",
      "Books > Engineering & Transportation > Engineering > Electrical & Electronics",
      "Kindle Store > Kindle eBooks > Crafts, Hobbies & Home > How-to & Home Improvements",
    ],
    keywords: [
      "home electrical wiring",
      "DIY outlet switch",
      "circuit breaker basics",
      "residential wiring guide",
      "electrical safety home",
      "panel wiring explained",
      "home remodel electrical",
    ],
    formats: "both",
    suggestPriceEbook: "9.99",
    suggestPricePaperback: "18.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Add permanent SAFETY / licensed-electrician disclaimer in front matter (not only description).",
      "Have a licensed electrician skim technical chapters before publishing (liability + accuracy).",
      "Cover must clearly show title + author; no spine/back on ebook cover file.",
    ],
    warnings: [
      "Amazon may suppress or remove DIY electrical content that reads like unsafe how-to instructions.",
      "Avoid absolute claims like “code compliant in all states.”",
    ],
    requiredDisclaimer:
      "DISCLAIMER: This book is for educational information only and is not a substitute for licensed professional electrical work, local building codes, or manufacturer instructions. Improper electrical work can cause fire, injury, or death. Hire a licensed electrician for any work that requires a permit or exceeds your skill level.",
  },
  {
    catalogId: 730,
    title: "Plumbing Fundamentals",
    subtitle: "Jobsite Safety, Tools, and Core Residential Skills",
    author: "EbookGamez",
    description: `Build a solid foundation in residential plumbing—from safety and tools to the systems that keep water moving safely through a home.

Plumbing Fundamentals is written for students, apprentices, and serious DIYers who want clear explanations without fluff. You’ll learn:

• Jobsite safety, PPE, and hazard awareness
• Core tools and how professionals use them
• Water supply and drain concepts in plain language
• Practical habits that prevent costly mistakes
• When DIY stops and a licensed plumber must take over

Use this as a study companion or a careful homeowner reference—not as a license to ignore local codes.

IMPORTANT: Plumbing mistakes can cause flooding, mold, and contamination. Follow local codes and hire licensed professionals when required.`,
    categories: [
      "Books > Crafts, Hobbies & Home > How-to & Home Improvements > Plumbing & Household Fixtures",
      "Books > Engineering & Transportation > Engineering > Civil & Environmental",
      "Kindle Store > Kindle eBooks > Crafts, Hobbies & Home > How-to & Home Improvements",
    ],
    keywords: [
      "residential plumbing basics",
      "home plumbing guide",
      "DIY plumbing safety",
      "drain supply systems",
      "plumbing apprenticeship book",
      "fixture installation basics",
      "homeowner plumbing manual",
    ],
    formats: "both",
    suggestPriceEbook: "9.99",
    suggestPricePaperback: "17.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Add licensed-plumber / code disclaimer in front matter.",
      "Verify local-code language is general (not claiming universal compliance).",
    ],
    warnings: ["Trade how-to titles get extra scrutiny if they encourage unsafe work."],
    requiredDisclaimer:
      "DISCLAIMER: Educational use only. Plumbing work may require permits and a licensed plumber. Improper work can cause water damage, contamination, or injury. Follow local codes and manufacturer instructions.",
  },
  {
    catalogId: 735,
    title: "HVAC Fundamentals",
    subtitle: "Safety, Systems, and Career-Ready Basics",
    author: "EbookGamez",
    description: `Understand heating, ventilation, and air conditioning from the ground up—with safety first and career-ready clarity.

HVAC Fundamentals covers the core ideas every beginner needs:

• Jobsite safety habits and PPE
• How heating and cooling systems work together
• Airflow, comfort, and basic troubleshooting mindset
• Professional habits that protect customers and careers
• Clear boundaries: what trainees learn vs. what licensed techs must do

Ideal for students, helpers, and homeowners who want to speak the language of HVAC without cutting corners on safety.`,
    categories: [
      "Books > Engineering & Transportation > Engineering > Mechanical",
      "Books > Crafts, Hobbies & Home > How-to & Home Improvements > Heating, Ventilation & Air Conditioning",
      "Kindle Store > Kindle eBooks > Engineering & Transportation",
    ],
    keywords: [
      "HVAC fundamentals book",
      "heating cooling basics",
      "air conditioning guide",
      "HVAC safety training",
      "home HVAC systems",
      "HVAC career beginner",
      "ventilation basics explained",
    ],
    formats: "both",
    suggestPriceEbook: "9.99",
    suggestPricePaperback: "17.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Add EPA/refrigerant and licensed-tech disclaimer (especially any refrigerant-related content).",
      "Do not imply the reader can perform licensed refrigerant work without certification.",
    ],
    warnings: ["Refrigerant handling is heavily regulated—keep language educational."],
    requiredDisclaimer:
      "DISCLAIMER: Educational information only. HVAC and refrigerant work may require certification, licensing, and permits. Improper work can cause injury, property damage, or legal violations. Hire qualified professionals.",
  },
  {
    catalogId: 370,
    title: "The 30-Day Home EV Charging Guide",
    subtitle: "Choosing a Charger, Costs, Permits, Rebates, and Safe Installation Checklists",
    author: "EbookGamez",
    description: `Plan a reliable home EV charging setup in 30 days—without guessing on chargers, costs, permits, or safety.

This guide helps homeowners:

• Choose the right charger level for your driving habits
• Estimate costs and understand utility rebates
• Navigate permits and electrical considerations
• Use checklists for a safer, more reliable install
• Focus on the whole charging system—not just the box on the wall

Perfect for new EV owners and anyone preparing a home upgrade in 2025–2026.

DISCLAIMER: Electrical and permitting requirements vary. Hire licensed professionals for installation when required.`,
    categories: [
      "Books > Engineering & Transportation > Automotive > Electric & Hybrid",
      "Books > Crafts, Hobbies & Home > How-to & Home Improvements > Do-It-Yourself",
      "Kindle Store > Kindle eBooks > Engineering & Transportation > Automotive",
    ],
    keywords: [
      "home EV charger guide",
      "Level 2 charging install",
      "EV charger permits rebates",
      "electric vehicle home charging",
      "EVSE installation checklist",
      "utility rebate EV charger",
      "safe home EV charging",
    ],
    formats: "both",
    suggestPriceEbook: "8.99",
    suggestPricePaperback: "16.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["Keep electrical install steps advisory; push licensed electrician for panel work."],
    warnings: ["Utility rebate details go stale—add “verify with your utility” language if missing."],
    requiredDisclaimer:
      "DISCLAIMER: Electrical codes, permits, and rebate programs vary by location and change over time. Verify requirements locally. Hire a licensed electrician for panel or hardwired installations.",
  },
  {
    catalogId: 566,
    title: "Product Photography for Etsy & Amazon Sellers",
    subtitle: "Lighting Setups, Flatlays, Background Removal, and Conversion Images",
    author: "EbookGamez",
    description: `Shoot product photos that sell—lighting, flatlays, backgrounds, and marketplace-ready image stacks for Etsy and Amazon.

Learn practical setups for:

• Lighting that makes products look trustworthy
• Flatlay and lifestyle compositions that convert
• Background cleanup and consistent brand look
• What Amazon and Etsy image stacks actually need
• Workflow tips for busy sellers (not studio perfectionists)

Built for makers and resellers who need better photos without a full studio budget.`,
    categories: [
      "Books > Arts & Photography > Photography & Video > Techniques > Digital",
      "Books > Business & Money > Small Business & Entrepreneurship > E-Commerce",
      "Kindle Store > Kindle eBooks > Arts & Photography > Photography",
    ],
    keywords: [
      "product photography sellers",
      "Etsy product photos",
      "Amazon listing images",
      "flatlay lighting setup",
      "ecommerce photography guide",
      "background removal products",
      "marketplace photo tips",
    ],
    formats: "both",
    suggestPriceEbook: "8.99",
    suggestPricePaperback: "16.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [],
    warnings: [
      "Interior example photos must be original or properly licensed—not scraped stock with unclear rights.",
      "Do not show Amazon/Etsy logos in ways that imply official partnership.",
    ],
    requiredDisclaimer: null,
  },
  {
    catalogId: 452,
    title: "Sell Digital Products with Canva & Etsy",
    subtitle: "A Complete Tutorial: Design, SEO, Mockups, and Listings",
    author: "EbookGamez",
    description: `Turn Canva designs into Etsy digital products that sell—demand research, design, SEO, mockups, and listing workflow.

You’ll learn how to:

• Choose digital products with real demand
• Design faster in Canva without looking generic
• Write SEO titles and tags that shoppers actually search
• Create mockups that increase clicks
• List and organize files for smooth delivery

A practical side-hustle tutorial for creators who want a complete path from idea to listing.`,
    categories: [
      "Books > Business & Money > Small Business & Entrepreneurship > E-Commerce",
      "Books > Computers & Technology > Graphic Design",
      "Kindle Store > Kindle eBooks > Business & Money > Small Business",
    ],
    keywords: [
      "sell digital products Etsy",
      "Canva Etsy tutorial",
      "Etsy SEO printables",
      "digital download business",
      "Canva mockups sellers",
      "passive income printables",
      "Etsy listing optimization",
    ],
    formats: "both",
    suggestPriceEbook: "8.99",
    suggestPricePaperback: "15.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [],
    warnings: [
      "Do not include trademarked Canva/Etsy brand assets as if endorsed.",
      "Avoid guaranteeing income results (“make $X/month”).",
    ],
    requiredDisclaimer:
      "Results vary. This book provides education and examples only—not income guarantees.",
  },
  {
    catalogId: 323,
    title: "GLP-1 Weight Loss Without the Shots",
    subtitle: "Nutrition, Strength Training, and Habit Protocols",
    author: "EbookGamez",
    description: `Support your body with nutrition, strength training, and habit systems—especially if you are navigating appetite changes and modern weight-loss conversations.

This book focuses on lifestyle foundations:

• What GLP-1 medications are discussed as (high-level, non-prescriptive)
• Protein, strength, and muscle-conscious habits
• Practical meal and routine frameworks
• Sustainable habit protocols—not crash diets

Not medical advice. Not a prescription guide. Not a substitute for your clinician.

If you want a careful, practical companion for nutrition and training habits—not drug instructions—this book is for you.`,
    categories: [
      "Books > Health, Fitness & Dieting > Diets & Weight Loss > Weight Loss",
      "Books > Health, Fitness & Dieting > Exercise & Fitness > Weight Training",
      "Kindle Store > Kindle eBooks > Health, Fitness & Dieting",
    ],
    keywords: [
      "GLP-1 lifestyle habits",
      "protein strength weight loss",
      "appetite aware nutrition",
      "muscle retention habits",
      "weight loss habit protocol",
      "strength training beginners",
      "sustainable nutrition plan",
    ],
    formats: "both",
    suggestPriceEbook: "8.99",
    suggestPricePaperback: "15.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "MUST add strong medical disclaimer on cover page / front matter.",
      "Remove or soften any language that sounds like prescribing, dosing, or diagnosing.",
      "Do not use brand drug names in a way that implies treatment instructions (Ozempic/Wegovy etc.). Prefer general “GLP-1 medications” + clinician guidance.",
      "Have a clinician or registered dietitian review before publishing.",
    ],
    warnings: [
      "Health categories are high-rejection risk on KDP if content looks like medical advice.",
      "Amazon may reject covers or titles that look like drug marketing.",
    ],
    requiredDisclaimer:
      "MEDICAL DISCLAIMER: This book is for educational and informational purposes only. It is not medical advice, diagnosis, or treatment. It does not prescribe medications or dosages. Always consult a licensed healthcare professional before changing diet, exercise, or medication. Never start, stop, or alter medication based on a book.",
  },
  {
    catalogId: 181,
    title: "The Perimenopause Blueprint (Ages 35–50)",
    subtitle: "Fix Sleep, Mood Swings, Weight Gain, and Hormone-Related Anxiety",
    author: "EbookGamez",
    description: `A practical companion for women navigating perimenopause symptoms—sleep, mood, weight shifts, and anxiety—with lifestyle frameworks you can actually use.

Inside:

• A clear map of common perimenopause signals
• Sleep, stress, and daily-rhythm strategies
• Nutrition and movement ideas for real life
• Tracking tools to discuss with your clinician

This is supportive education—not hormone therapy prescriptions or a substitute for medical care.`,
    categories: [
      "Books > Health, Fitness & Dieting > Women's Health > Menopause",
      "Books > Health, Fitness & Dieting > Mental Health",
      "Kindle Store > Kindle eBooks > Health, Fitness & Dieting > Women's Health",
    ],
    keywords: [
      "perimenopause symptoms guide",
      "perimenopause sleep mood",
      "women hormone midlife",
      "perimenopause anxiety help",
      "midlife women wellness",
      "ages 35 to 50 health",
      "menopause transition book",
    ],
    formats: "both",
    suggestPriceEbook: "8.99",
    suggestPricePaperback: "15.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Add medical disclaimer; avoid “fix hormones” as a medical claim—rephrase to lifestyle support.",
      "Subtitle “Fix …” may be too absolute for KDP health—consider softer wording on Amazon listing if rejected.",
    ],
    warnings: ["Women’s health claims attract stricter review."],
    requiredDisclaimer:
      "MEDICAL DISCLAIMER: Educational only. Not medical advice or treatment. Consult a qualified clinician for symptoms, hormones, and medications.",
  },
  {
    catalogId: 501,
    title: "High-Protein Meal Prep Cookbook for Busy People",
    subtitle: "30–40g Protein Meals, Budget-Friendly",
    author: "EbookGamez",
    description: `Meal prep that hits 30–40g protein without complicated chef routines—built for busy schedules and real grocery budgets.

Includes:

• Clear protein targets without overwhelm
• Batch-friendly meals for weeknights
• Budget-conscious shopping mindset
• Practical prep systems you can repeat

Recipes should be kitchen-tested before you rely on exact nutrition claims in marketing.`,
    categories: [
      "Books > Cookbooks, Food & Wine > Special Diet > High Protein",
      "Books > Cookbooks, Food & Wine > Quick & Easy",
      "Kindle Store > Kindle eBooks > Cookbooks, Food & Wine",
    ],
    keywords: [
      "high protein meal prep",
      "30 gram protein meals",
      "busy weeknight meal prep",
      "budget high protein recipes",
      "batch cooking protein",
      "meal prep cookbook adults",
      "high protein dinners easy",
    ],
    formats: "both",
    suggestPriceEbook: "7.99",
    suggestPricePaperback: "16.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Kitchen-test recipes and nutrition numbers before claiming exact macros.",
      "Food photos must match the actual recipes (misleading images = rejection risk).",
    ],
    warnings: ["AI recipe books are frequently suppressed if they feel generic/untested."],
    requiredDisclaimer:
      "Nutrition estimates are approximate. Adjust for allergies and medical needs. Consult a professional for specialized diets.",
  },
  {
    catalogId: 199,
    title: "30-Day Nervous System Reset Workbook",
    subtitle: "Somatic Exercises, Breathwork, and Micro-Habits for Anxiety Relief",
    author: "EbookGamez",
    description: `A finishable 30-day workbook of somatic exercises, breathwork, and micro-habits designed to support calmer days.

You’ll get:

• A structured 30-day system (not endless theory)
• Body-based practices and short daily prompts
• Micro-habits that fit real schedules
• A supportive tone for anxious overthinkers

Educational self-help—not therapy or clinical treatment.`,
    categories: [
      "Books > Self-Help > Anxieties & Phobias",
      "Books > Health, Fitness & Dieting > Mental Health > Anxiety Disorders",
      "Kindle Store > Kindle eBooks > Self-Help > Anxieties & Phobias",
    ],
    keywords: [
      "nervous system workbook",
      "somatic anxiety exercises",
      "30 day anxiety reset",
      "breathwork for calm",
      "anxiety relief workbook",
      "polyvagal beginner practices",
      "daily calm micro habits",
    ],
    formats: "both",
    suggestPriceEbook: "7.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Add “not therapy / not a substitute for professional mental health care” disclaimer.",
      "Avoid claiming to diagnose or treat anxiety disorders.",
    ],
    warnings: ["Mental-health workbooks need careful wording to avoid medical claims."],
    requiredDisclaimer:
      "This workbook is educational self-help, not psychotherapy or medical treatment. If you are in crisis, contact local emergency services or a qualified mental health professional.",
  },
  {
    catalogId: 303,
    title: "ADHD-Friendly Productivity Workbook",
    subtitle: "Time-Blocking, Dopamine Menu Planning & Focus Sprints for Adults",
    author: "EbookGamez",
    description: `A practical workbook for ADHD adults who need systems that work with their brain—time-blocking, dopamine menus, and focus sprints.

Includes worksheets and frameworks for:

• Planning without shame spirals
• Dopamine-aware task design
• Short focus sprints you can finish
• Executive-function-friendly templates

Not a diagnosis tool. Not medical treatment. A productivity companion.`,
    categories: [
      "Books > Self-Help > Time Management",
      "Books > Health, Fitness & Dieting > Mental Health",
      "Kindle Store > Kindle eBooks > Self-Help > Happiness > Personal Transformation",
    ],
    keywords: [
      "ADHD productivity workbook",
      "ADHD time blocking adults",
      "dopamine menu planning",
      "focus sprints ADHD",
      "executive function templates",
      "ADHD planner adults",
      "ADHD work system",
    ],
    formats: "both",
    suggestPriceEbook: "7.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["Disclaimer: not diagnostic or medical treatment for ADHD."],
    warnings: [],
    requiredDisclaimer:
      "This book is educational and organizational support only. It does not diagnose or treat ADHD. Consult a qualified clinician for medical questions.",
  },
  {
    catalogId: 227,
    title: "Dopamine Reset Motivation",
    subtitle: "A 30-Day Plan to Beat Scroll Addiction and Get Your Drive Back",
    author: "EbookGamez",
    description: `A 30-day plan to reduce scroll addiction, rebuild focus, and get your motivation back—without pretending willpower alone is enough.

You’ll learn:

• Why the scroll loop hijacks drive
• A realistic 30-day reset structure
• Focus rebuild habits for phones and social apps
• Motivation practices that don’t rely on shame

Self-help education—not clinical addiction treatment.`,
    categories: [
      "Books > Self-Help > Motivational",
      "Books > Self-Help > Personal Transformation",
      "Kindle Store > Kindle eBooks > Self-Help > Motivational",
    ],
    keywords: [
      "dopamine detox plan",
      "phone addiction reset",
      "scroll addiction help",
      "30 day focus challenge",
      "digital minimalism motivation",
      "rebuild drive habits",
      "social media detox plan",
    ],
    formats: "both",
    suggestPriceEbook: "6.99",
    suggestPricePaperback: "13.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["Avoid clinical addiction-treatment claims."],
    warnings: ["Crowded niche—cover and subtitle specificity matter."],
    requiredDisclaimer:
      "Educational self-help only. Not a substitute for professional mental health care.",
  },
  {
    catalogId: 401,
    title: "Kawaii Food & Drink Coloring Book",
    subtitle: "Cute Snacks, Boba, Desserts & Café Scenes — Easy Bold Lines",
    author: "EbookGamez",
    description: `Color cute snacks, boba, desserts, and café scenes with easy bold-line kawaii pages made for stress relief and cozy creative time.

Perfect for:

• Beginners and bold-and-easy fans
• Kawaii and food aesthetic lovers
• Gift-ready coloring sessions

Print-friendly pages designed for markers and gel pens (test a page first).`,
    categories: [
      "Books > Crafts, Hobbies & Home > Crafts & Hobbies > Coloring Books for Grown-Ups",
      "Books > Humor & Entertainment > Puzzles & Games > Coloring Books",
      "Kindle Store > Kindle eBooks > Crafts, Hobbies & Home > Crafts & Hobbies",
    ],
    keywords: [
      "kawaii food coloring",
      "boba dessert coloring book",
      "bold easy coloring adults",
      "cafe scenes coloring",
      "cute snacks coloring pages",
      "stress relief coloring food",
      "kawaii cafe coloring",
    ],
    formats: "paperback",
    suggestPriceEbook: "2.99",
    suggestPricePaperback: "8.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Confirm 40+ unique print-ready pages (live check previously found ~30; page-040 missing).",
      "Export print PDF at 8.5x11 or 8.5x8.5, 300 DPI, single-sided coloring layout.",
      "Disclose AI-generated images on KDP.",
      "Ensure pages are not near-duplicates.",
    ],
    warnings: [
      "Coloring books sell best as paperback/printables; Kindle coloring UX is weak.",
      "Low page count is a top customer-return reason.",
    ],
    requiredDisclaimer: null,
  },
  {
    catalogId: 261,
    title: "Cozy Fantasy Coloring Book",
    subtitle: "Cottagecore Scenes, Magical Forest Creatures & Bookish Nooks",
    author: "EbookGamez",
    description: `Escape into cottagecore forests, magical creatures, and bookish nooks with cozy fantasy coloring pages designed for calm, creative evenings.`,
    categories: [
      "Books > Crafts, Hobbies & Home > Crafts & Hobbies > Coloring Books for Grown-Ups",
      "Books > Science Fiction & Fantasy > Fantasy",
      "Kindle Store > Kindle eBooks > Crafts, Hobbies & Home",
    ],
    keywords: [
      "cozy fantasy coloring",
      "cottagecore coloring book",
      "magical forest coloring",
      "bookish nook coloring",
      "cozy witchy coloring pages",
      "fantasy stress relief coloring",
      "cottagecore adult coloring",
    ],
    formats: "paperback",
    suggestPriceEbook: "2.99",
    suggestPricePaperback: "8.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Increase unique page count to 40+ and verify print contrast (line art, not muddy AI gray).",
      "Disclose AI-generated images.",
    ],
    warnings: ["Kindle optional; paperback is the real product."],
    requiredDisclaimer: null,
  },
  {
    catalogId: 429,
    title: "Mindful Mandalas for Anxiety Relief",
    subtitle: "Guided Coloring Prompts & Daily Calm Challenges",
    author: "EbookGamez",
    description: `Mandala coloring with gentle mindfulness prompts and daily calm challenges—for readers who want more than blank patterns.`,
    categories: [
      "Books > Crafts, Hobbies & Home > Crafts & Hobbies > Coloring Books for Grown-Ups",
      "Books > Self-Help > Anxieties & Phobias",
      "Kindle Store > Kindle eBooks > Self-Help",
    ],
    keywords: [
      "mandala coloring anxiety",
      "mindful coloring prompts",
      "daily calm coloring book",
      "anxiety relief coloring pages",
      "guided mandala workbook",
      "stress relief mandalas",
      "mindfulness coloring adults",
    ],
    formats: "paperback",
    suggestPriceEbook: "2.99",
    suggestPricePaperback: "8.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Do not claim medical treatment of anxiety—keep “stress relief / mindfulness” framing.",
      "Need enough unique mandala pages (40+ recommended).",
    ],
    warnings: ["Generic mandala books underperform; keep the guided-prompt angle visible on cover."],
    requiredDisclaimer:
      "Coloring and mindfulness prompts are for relaxation support only—not medical or psychological treatment.",
  },
  {
    catalogId: 658,
    title: "The House That Remembers",
    subtitle: "A Gothic Horror Novel",
    author: "EbookGamez",
    description: `A wind-scoured moor. A decaying Victorian house. Secrets that do not stay buried.

When Evelyn Ward arrives at the mansion that seems to remember more than it should, she finds that some houses don’t keep secrets—they keep people.

A gothic horror novel for readers who love atmosphere, dread, and haunted estates.`,
    categories: [
      "Books > Literature & Fiction > Horror > Gothic",
      "Books > Mystery, Thriller & Suspense > Thrillers > Supernatural",
      "Kindle Store > Kindle eBooks > Literature & Fiction > Horror",
    ],
    keywords: [
      "gothic horror novel",
      "haunted house fiction",
      "victorian gothic thriller",
      "atmospheric horror book",
      "moor haunted mansion",
      "supernatural gothic novel",
      "dark literary horror",
    ],
    formats: "both",
    suggestPriceEbook: "4.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["AI text disclosure required. Human edit pass recommended for dialogue polish."],
    warnings: [],
    requiredDisclaimer: null,
  },
  {
    catalogId: 711,
    title: "The Neighbor's Lie",
    subtitle: "A Domestic Psychological Thriller",
    author: "EbookGamez",
    description: `Dusk makes everything look staged—until the neighbor’s story stops adding up.

A domestic psychological thriller about trust, suburbia, and the lie living next door.

For fans of neighbor-next-door suspense and twisty domestic thrillers.`,
    categories: [
      "Books > Mystery, Thriller & Suspense > Thrillers > Psychological",
      "Books > Mystery, Thriller & Suspense > Thrillers > Suspense",
      "Kindle Store > Kindle eBooks > Mystery, Thriller & Suspense > Thrillers",
    ],
    keywords: [
      "domestic thriller novel",
      "psychological thriller neighbor",
      "suburban suspense book",
      "twist ending thriller",
      "neighbor next door mystery",
      "domestic suspense fiction",
      "unreliable neighbor thriller",
    ],
    formats: "both",
    suggestPriceEbook: "4.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["Confirm live manuscript title/H1 match The Neighbor's Lie (catalog IDs differ across environments)."],
    warnings: [],
    requiredDisclaimer: null,
  },
  {
    catalogId: 713,
    title: "The Last Upload",
    subtitle: "A Near-Future Science Fiction Thriller",
    author: "EbookGamez",
    description: `In Vanta City, rain updates in neon packets—and a final stream countdown may be the last thing you ever upload.

A near-future science fiction thriller about identity, digital afterlives, and what remains when the broadcast ends.`,
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction > Cyberpunk",
      "Books > Mystery, Thriller & Suspense > Thrillers > Technothrillers",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction",
    ],
    keywords: [
      "cyberpunk thriller novel",
      "near future sci fi",
      "digital identity thriller",
      "technothriller science fiction",
      "neon city sci fi",
      "mind upload fiction",
      "dystopian tech thriller",
    ],
    formats: "both",
    suggestPriceEbook: "4.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["Confirm manuscript is The Last Upload (not a mismatched fantasy draft under same local ID)."],
    warnings: [],
    requiredDisclaimer: null,
  },

  // ── Second priority list ──────────────────────────────────────────────────
  {
    catalogId: 530,
    title: "Anxious Attachment & Modern Dating",
    subtitle: "Boundaries, Communication, and Calmer Relationships",
    author: "EbookGamez",
    description: `Understand anxious attachment patterns in modern dating—and practice clearer boundaries, calmer communication, and healthier relationship habits.

This practical guide helps readers recognize attachment triggers, communicate needs without spiraling, and build dating habits that feel safer and more grounded. Inside you’ll find:

• Plain-English attachment patterns in dating apps and relationships
• Boundary scripts and communication exercises
• Strategies for jealousy, reassurance-seeking, and post-date anxiety
• Reflection prompts for patterns that keep repeating

Written for adults who want tools—not diagnosis. This is educational self-help, not therapy.`,
    categories: [
      "Books > Self-Help > Relationships",
      "Books > Health, Fitness & Dieting > Mental Health",
      "Kindle Store > Kindle eBooks > Self-Help > Relationships",
    ],
    keywords: [
      "anxious attachment dating",
      "attachment style relationships",
      "dating anxiety workbook",
      "relationship boundaries guide",
      "modern dating communication",
      "secure attachment habits",
      "anxiety in relationships",
    ],
    formats: "both",
    suggestPriceEbook: "7.99",
    suggestPricePaperback: "16.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Add “not therapy / not a diagnosis” disclaimer in front matter.",
      "Remove or soften any clinical diagnostic language that implies professional treatment.",
      "Have a licensed clinician skim for accuracy before marketing as psychological guidance.",
    ],
    warnings: ["Amazon may remove mental-health titles that sound like medical advice."],
    requiredDisclaimer:
      "DISCLAIMER: This book is for educational and informational purposes only. It is not therapy, counseling, or a substitute for professional mental-health care. It does not diagnose or treat any condition. If you are in crisis, contact local emergency services or a qualified clinician.",
  },
  {
    catalogId: 670,
    title: "The Anxiety Workbook: 12 Weeks of CBT Exercises for Calming Your Mind",
    subtitle: "Structured Weekly Practices for Everyday Calm",
    author: "EbookGamez",
    description: `A structured 12-week workbook of CBT-inspired exercises to help you practice calmer thinking habits, grounding skills, and weekly check-ins.

Each week includes short explanations, worksheets, and reflection prompts you can complete at your own pace. Designed as an educational self-help workbook—not a clinical treatment program.`,
    categories: [
      "Books > Self-Help > Anxieties & Phobias",
      "Books > Health, Fitness & Dieting > Mental Health > Anxiety Disorders",
      "Kindle Store > Kindle eBooks > Self-Help > Mood Disorders",
    ],
    keywords: [
      "anxiety workbook adults",
      "CBT exercises workbook",
      "12 week anxiety plan",
      "calming mind exercises",
      "anxiety worksheets printable",
      "cognitive behavioral self help",
      "worry journal workbook",
    ],
    formats: "both",
    suggestPriceEbook: "7.99",
    suggestPricePaperback: "17.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Do NOT claim this workbook treats, cures, or replaces therapy/medication.",
      "Add strong educational disclaimer; prefer “CBT-inspired exercises” wording over clinical promises.",
      "Qualified clinical review recommended before selling as therapeutic guidance.",
      "Paperback worksheets need writable margins / print-friendly layout (not tiny ebook-only formatting).",
    ],
    warnings: ["Activity workbooks convert better in paperback; ensure interior PDF has fillable space."],
    requiredDisclaimer:
      "DISCLAIMER: Educational self-help only. Not therapy, not a medical device, and not a substitute for licensed mental-health care. These exercises are educational practices and are not a treatment program for any diagnosis.",
  },
  {
    catalogId: 536,
    title: "Air Fryer Mediterranean: 60 Heart-Healthy, Anti-Inflammatory Recipes in 20 Minutes or Less",
    subtitle: "Fast Mediterranean Meals for Busy Cooks",
    author: "EbookGamez",
    description: `Sixty Mediterranean-inspired air fryer recipes designed for busy cooks who want flavorful meals in about 20 minutes or less.

Expect weeknight-friendly ingredients, clear steps, and meal ideas that lean on vegetables, herbs, olive oil, fish, and legumes. Kitchen-test recipes before relying on cook times for your specific air fryer model.`,
    categories: [
      "Books > Cookbooks, Food & Wine > Quick & Easy",
      "Books > Cookbooks, Food & Wine > Regional & International > European > Mediterranean",
      "Kindle Store > Kindle eBooks > Cookbooks, Food & Wine > Special Appliances",
    ],
    keywords: [
      "air fryer mediterranean",
      "anti inflammatory recipes",
      "heart healthy cookbook",
      "20 minute air fryer",
      "mediterranean meal ideas",
      "quick healthy dinners",
      "olive oil vegetable recipes",
    ],
    formats: "both",
    suggestPriceEbook: "7.99",
    suggestPricePaperback: "18.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Remove or qualify disease claims (“heart-healthy,” “anti-inflammatory”) unless substantiated; Amazon health/food claims are scrutinized.",
      "Kitchen-test recipes and cook times; note air fryer model variance.",
      "Include allergen notes; do not invent nutrition facts.",
    ],
    warnings: ["Consider softening subtitle health claims to lifestyle language if you cannot cite sources."],
    requiredDisclaimer:
      "DISCLAIMER: Recipes are for general culinary inspiration. They are not medical nutrition therapy and do not diagnose, treat, or prevent disease. Consult a qualified clinician or registered dietitian for personal dietary needs.",
  },
  {
    catalogId: 620,
    title: "A Carpenter's Quiet Promise",
    subtitle: "A Heartfelt Second-Chance Love Story",
    author: "EbookGamez",
    description: `A small-town bookshop, a second chance, and the kind of love story that smells like paperbacks and rain on maple leaves.

When the past walks back through the shop door, two hearts must decide whether home is a place—or a person. A warm contemporary romance for readers who love bookish settings and emotional payoff.`,
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Romantic Comedy",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "small town romance",
      "bookshop romance novel",
      "second chance love story",
      "contemporary romance ebook",
      "bookish romance read",
      "heartfelt romance fiction",
      "maple street romance",
    ],
    formats: "both",
    suggestPriceEbook: "4.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Confirm emotional climax and HEA/HFN payoff match romance buyer expectations.",
      "Cover must look like romance (couple/setting), not generic stock.",
    ],
    warnings: ["Romance category is competitive; strong blurb + cover sell the click."],
    requiredDisclaimer: null,
  },
  {
    catalogId: 666,
    title: "Watercolor Painting for Absolute Beginners: Your First 30 Paintings",
    subtitle: "Step-by-Step Projects from Blank Page to Finished Piece",
    author: "EbookGamez",
    description: `Learn watercolor by completing thirty beginner projects—clear steps, supply lists, and practice that builds real skill from the first wash to the thirtieth painting.

Ideal for absolute beginners who want guided projects instead of theory-only instruction.`,
    categories: [
      "Books > Arts & Photography > Painting > Watercolor",
      "Books > Arts & Photography > Study & Teaching",
      "Kindle Store > Kindle eBooks > Arts & Photography > Art > Painting",
    ],
    keywords: [
      "watercolor for beginners",
      "first watercolor paintings",
      "step by step watercolor",
      "beginner art instruction",
      "learn watercolor projects",
      "watercolor workbook adults",
      "easy watercolor tutorials",
    ],
    formats: "both",
    suggestPriceEbook: "8.99",
    suggestPricePaperback: "19.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Must include genuine step-by-step instructional images (process stages), not decorative AI art alone.",
      "Paperback print quality of watercolor photos/illustrations must be 300 DPI.",
      "Do not promise “master watercolor in 30 days” if content is thin.",
    ],
    warnings: ["Buyers expect usable demos; text-only watercolor books get returns."],
    requiredDisclaimer: null,
  },
  {
    catalogId: 709,
    title: "Kindergarten Reading & Writing: Complete School Year",
    subtitle: "Lessons, Practice Pages, and Progress Checks",
    author: "EbookGamez",
    description: `A full school-year style kindergarten reading and writing practice book with lessons, worksheets, and progress checks for early literacy.

Built for parents, tutors, and educators who want structured practice—not busywork. Review coverage with an educator before promising “complete” standards alignment.`,
    categories: [
      "Books > Education & Teaching > Schools & Teaching > Early Childhood Education",
      "Books > Children's Books > Education & Reference > Reading & Writing",
      "Kindle Store > Kindle eBooks > Education & Teaching",
    ],
    keywords: [
      "kindergarten reading workbook",
      "kindergarten writing practice",
      "early literacy worksheets",
      "homeschool kindergarten reading",
      "alphabet phonics practice",
      "school year kindergarten",
      "kids handwriting workbook",
    ],
    formats: "paperback",
    suggestPriceEbook: "0.00",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Educator review required before “complete school year” claim.",
      "Printable/paperback worksheets must be large, clear, and age-appropriate.",
      "Ebook format is weak for writing practice — prioritize paperback/PDF.",
      "No children’s photos that look like real kids in unsafe or sexualized contexts (KDP child content rules).",
    ],
    warnings: ["Teachers Pay Teachers may be a better first channel than KDP for school worksheets."],
    requiredDisclaimer:
      "DISCLAIMER: Educational practice material. Not an official curriculum adoption and not affiliated with any school district or state standards body.",
  },
  {
    catalogId: 698,
    title: "Grade 1 Mathematics: Complete School Year",
    subtitle: "Lessons, Practice, and Answer Keys",
    author: "EbookGamez",
    description: `Grade 1 math practice covering a school-year sequence of lessons, exercises, and answer keys for parents, tutors, and educators.

Verify lesson progression and answer keys before publishing the “complete school year” promise.`,
    categories: [
      "Books > Education & Teaching > Studying & Workbooks > Workbooks",
      "Books > Children's Books > Education & Reference > Math",
      "Kindle Store > Kindle eBooks > Education & Teaching > Studying & Workbooks",
    ],
    keywords: [
      "grade 1 math workbook",
      "first grade mathematics",
      "homeschool grade 1 math",
      "addition subtraction practice",
      "elementary math worksheets",
      "school year math grade 1",
      "kids math answer key",
    ],
    formats: "paperback",
    suggestPriceEbook: "0.00",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "Verify every answer key before upload.",
      "Educator review of scope/sequence required for “complete school year.”",
      "Prioritize paperback; ebook is poor for math worksheets.",
    ],
    warnings: ["Bundle opportunity with Kindergarten Reading (#709) after both pass review."],
    requiredDisclaimer:
      "DISCLAIMER: Educational practice material. Not an official curriculum adoption.",
  },
  {
    catalogId: 466,
    title: "High-Protein, High-Fiber Meal Prep for GLP-1 Users",
    subtitle: "Practical Meal Ideas to Support Your Routine",
    author: "EbookGamez",
    description: `Meal-prep ideas emphasizing protein and fiber for people who want practical kitchen routines while using GLP-1 medications—as discussed with their clinician.

This is a cookbook-style meal planning guide, not medical advice. Always follow your prescriber and a registered dietitian for personal nutrition.`,
    categories: [
      "Books > Cookbooks, Food & Wine > Special Diet",
      "Books > Health, Fitness & Dieting > Diets & Weight Loss",
      "Kindle Store > Kindle eBooks > Cookbooks, Food & Wine > Special Diet",
    ],
    keywords: [
      "GLP-1 meal prep",
      "high protein meal prep",
      "high fiber recipes",
      "weight loss meal ideas",
      "protein fiber cookbook",
      "busy week meal prep",
      "appetite support meals",
    ],
    formats: "both",
    suggestPriceEbook: "8.99",
    suggestPricePaperback: "18.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: [
      "HIGH RISK: Do not claim GLP-1 drugs work better with these meals, cure obesity, or replace medical care.",
      "Registered dietitian review required before publishing.",
      "Front-matter medical disclaimer mandatory; no drug brand endorsements.",
      "Avoid implying the book is affiliated with Ozempic/Wegovy/Mounjaro manufacturers.",
    ],
    warnings: ["Amazon aggressively polices drug-adjacent health claims. Soften title/marketing if needed."],
    requiredDisclaimer:
      "DISCLAIMER: Not medical advice. Not affiliated with any pharmaceutical company. GLP-1 medications require a licensed prescriber. Nutrition needs vary; consult your clinician and a registered dietitian before changing your diet.",
  },
  {
    catalogId: 678,
    title: "Dancing in the Rain at Midnight: A Second-Chance Love Story",
    subtitle: "A Contemporary Romance",
    author: "EbookGamez",
    description: `A second-chance romance about unfinished feelings, midnight rain, and choosing each other again when life finally makes room for love.

For readers who want emotional reunion, clear romantic tension, and a satisfying happily-ever-after.`,
    categories: [
      "Books > Romance > Contemporary",
      "Books > Romance > Multicultural & Interracial",
      "Kindle Store > Kindle eBooks > Romance > Contemporary",
    ],
    keywords: [
      "second chance romance",
      "contemporary love story",
      "emotional romance novel",
      "reunion romance ebook",
      "happily ever after romance",
      "rainy night romance",
      "adult romance fiction",
    ],
    formats: "both",
    suggestPriceEbook: "4.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["Confirm HEA and romance arc payoff; cover must signal romance genre."],
    warnings: [],
    requiredDisclaimer: null,
  },
  {
    catalogId: 626,
    title: "The Memory Merchant: A Cyberpunk Noir",
    subtitle: "Stolen Memories. Deadly Contracts.",
    author: "EbookGamez",
    description: `In a rain-slick megacity where memories are currency, a burned-out broker takes one last contract—and discovers some pasts refuse to stay sold.

A cyberpunk noir about identity, guilt, and the black market of the mind.`,
    categories: [
      "Books > Science Fiction & Fantasy > Science Fiction > Cyberpunk",
      "Books > Mystery, Thriller & Suspense > Mystery > Hard-Boiled",
      "Kindle Store > Kindle eBooks > Science Fiction & Fantasy > Science Fiction > Cyberpunk",
    ],
    keywords: [
      "cyberpunk noir novel",
      "memory theft sci fi",
      "neon dystopia thriller",
      "hard boiled science fiction",
      "mind market cyberpunk",
      "tech noir ebook",
      "dystopian detective fiction",
    ],
    formats: "both",
    suggestPriceEbook: "4.99",
    suggestPricePaperback: "14.99",
    aiGeneratedText: true,
    aiGeneratedImages: true,
    blockers: ["Opening chapters must establish unique premise vs generic cyberpunk tropes."],
    warnings: [],
    requiredDisclaimer: null,
  },
];

export function getKdpListing(catalogId: number): KdpListing | undefined {
  return KDP_PACK_BOOKS.find((b) => b.catalogId === catalogId);
}
