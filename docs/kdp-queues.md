# KDP queues

## Kindle upload rule (research: Amazon G6GTK3T3NUHKLEFX)

Upload **manuscript EPUB** and **marketing cover JPG** as two separate KDP slots.
EPUB must declare a cover **image** in OPF — never an HTML `cover.xhtml` page (causes double cover / conversion fail).
Re-export: `npx tsx --import ./script/load-env.ts script/reexport-kdp-epubs-safe.ts`

## Money priority first (~20 quality-screened)
Upload these first for profit potential (high-intent how-to + best fiction).  
Guide: `docs/kdp-money-priority.md` · code: `shared/kdpMoneyPriority.ts`  
**Batches:** `2026-12-12` ranks 1–20 · `2026-12-14` ranks 21–40 (research-weighted fiction).  
**Full packs (EPUB + cover + KDP/D2D listing):** `tmp/kdp-money-priority/` — open `START-HERE.txt`.  
Paste sheets: `node script/run-tsx.mjs script/export-kdp-money-priority-sheets.ts`  
Full packs: `node script/run-tsx.mjs script/export-kdp-money-priority-packs.ts`  
Electrical Wiring is on **QUALITY HOLD** until chapter illustrations pass audit.

## Upload now
See `tmp/kdp-upload-now/` (40 fiction titles) and `KDP-FILE-SEPARATION-RULES.txt`.
Source of truth: `shared/kdpQueues.ts` → `KDP_UPLOAD_NOW`.

## Fix later
Source of truth: `shared/kdpQueues.ts` → `KDP_FIX_LATER`.

- **Plumbing Fundamentals** — Manuscript pulled from live; needs licensed review + disclaimer before KDP
- **HVAC Fundamentals** — Manuscript pulled from live; needs licensed review + disclaimer before KDP
- **The Complete Home Electrical Wiring Guide** — Needs licensed review + disclaimer + diagram export
- **The 30-Day Home EV Charging Guide** — Electrical safety review + currency of rebates
- **Product Photography for Etsy Amazon Sellers** — Embed 39 illustrations; policy wording
- **Sell Digital Products with Canva Etsy** — Embed illustrations; no earnings guarantees
- **Watercolor Painting for Absolute Beginners** — Need real step-by-step art, not captions
- **High-Protein Meal Prep Cookbook for Busy People** — Illustration placeholders; recipe/nutrition review
- **Air Fryer Mediterranean** — Verify 60 recipes + soften health claims
- **High-Protein High-Fiber Meal Prep for GLP-1 Users** — Medical/nutrition review + title cleanup
- **GLP-1 Weight Loss Without the Shots** — HIGH RISK medical claims
- **The Perimenopause Blueprint (Ages 35-50)** — HIGH RISK medical claims; soften Fix language
- **Anxious Attachment Modern Dating** — Clinical boundaries + title reconciliation
- **Dopamine Reset Motivation** — Substantiate claims; no neurological guarantees
- **30-Day Nervous System Reset Workbook** — Clinical review; better as paperback
- **ADHD-Friendly Productivity Workbook** — Outline reconcile; clinical; paperback
- **The Anxiety Workbook: 12 Weeks of CBT Exercises** — Clinical review; paperback worksheets
- **Kawaii Food Drink Coloring Book** — Print-only; art pages not in EPUB text
- **Cozy Fantasy Coloring Book** — Print-only; verify art PDF
- **Mindful Mandalas for Anxiety Relief** — Print-only; verify art + claims
- **Kindergarten Reading & Writing: Complete School Year** — Paperback first; educator review; embed 51 illustrations
- **Grade 1 Mathematics: Complete School Year** — Paperback first; answer keys; educator review
- **Grade 8 Computer Science Foundations** — Incomplete vs outline (if present on prod)
- **College Composition I** — Manuscript pulled from live (local draft #804); confirm quality gate before KDP

## Holiday / Christmas upload now
See `docs/kdp-holiday.md` and `tmp/kdp-holiday-upload-now/`.
Source of truth: `shared/kdpQueues.ts` → `KDP_HOLIDAY_UPLOAD_NOW` (+ `KDP_HOLIDAY_QUALITY_HOLD`).
Pack-quality gate is **required** (cover + kids illustrations) — exporters refuse UPLOAD files on FAIL.
- #882 A Snowy Christmas Wish (YA 14–18) — packable
- #884 The Christmas Chronicles of Starry Pines (Children 6–12) — packable
- #883 The Night Santa Lost His Glasses — **QUALITY HOLD** (Ch13–14 missing illustrations)
Export: `node script/run-tsx.mjs script/export-kdp-holiday-now.ts`

## Kids upload now
See `tmp/kdp-kids-upload-now/` (4 children's chapter books).
Source of truth: `shared/kdpQueues.ts` → `KDP_KIDS_UPLOAD_NOW`.
Ages are per-book (Children audience — not adult 18–100).
Export: `npx tsx --import ./script/load-env.ts script/export-kdp-kids-now.ts`
