# KDP money-priority shortlist — quality screened

**What this is:** books to upload **first** for profit potential, ranked across dated batches.  
**What this is not:** a replacement for the full 40-book fiction pack in `tmp/kdp-upload-now/`. That pack stays.

**Quality rule (required before a book lands here):** structural publish gate + publishable cover + ≥15k words. Medical/clinical titles stayed off this list. Electrical Wiring is **held** (failed illustration chapters) even though it is top money potential.

Source of truth in code: `shared/kdpMoneyPriority.ts`  
Exports: `KDP_MONEY_PRIORITY` (all) · `KDP_MONEY_PRIORITY_BATCH_2026_12_12` · `KDP_MONEY_PRIORITY_BATCH_2026_12_14`

---

## How ranking works

| Factor | Weight |
|---|---|
| Buyer intent + price ceiling (DIY / trade / seller how-to) | Highest $ per sale |
| Genre demand + searchable tropes (romance / romantasy / thriller / fantasy) | Highest volume without ads |
| Length, cover, clean title | Discovery + conversion |
| Must pass quality screen | Non-negotiable |

Honest caveat: new titles with zero reviews do not guarantee sales. This order maximizes **price × intent** and **organic discovery odds**.

Research note (batch 2, 2026-12-14): Kindle ebook demand still clusters in **romance / romantasy**, then **thriller / mystery / gothic**, then **fantasy / sci-fi** with clear tropes.

---

## BATCH 2026-12-12 — ranks 1–20

| Rank | Title | Draft | Catalog | Bucket | Ebook $ | Paperback $ | Words | Why |
|---:|---|---:|---:|---|---:|---:|---:|---|
| 1 | Plumbing Fundamentals | 825 | 730 | high_intent | 9.99 | 17.99 | 51k | Trade DIY, high willingness to pay |
| 2 | HVAC Fundamentals | 823 | 735 | high_intent | 9.99 | 17.99 | 51k | Seasonal + career training |
| 3 | The 30-Day Home EV Charging Guide | 470 | 370 | high_intent | 8.99 | 16.99 | 47k | Active EV-owner search intent |
| 4 | Product Photography for Etsy & Amazon Sellers | 468 | 566 | high_intent | 8.99 | 16.99 | 41k | Seller ROI how-to; ads convert |
| 5 | Sell Digital Products with Canva & Etsy | 512 | 452 | high_intent | 8.99 | 15.99 | 43k | Side-hustle search demand |
| 6 | High-Protein Meal Prep Cookbook for Busy People | 301 | 501 | high_intent | 7.99 | 16.99 | 44k | Durable cookbook niche |
| 7 | Air Fryer Mediterranean | 353 | 536 | high_intent | 7.99 | 18.99 | 41k | High-volume cookbook search pair |
| 8 | Watercolor Painting for Absolute Beginners | 665 | 666 | high_intent | 8.99 | 19.99 | 45k | Project-based art instruction |
| 9 | The Neighbor's Lie | 708 | 711 | fiction | 4.99 | ~14–16 | 57k | Top thriller demand |
| 10 | A Carpenter's Quiet Promise | 630 | 620 | fiction | 4.99 | ~14–16 | 85k | Small-town romance searches |
| 11 | Her Name in His Glove: A Catcher–Coach Baseball Romance | 711 | — | fiction | 4.99 | ~14–16 | 78k | Sports romance niche |
| 12 | Readathon Rivals on Paper Street | 717 | 712 | fiction | 4.99 | ~14–16 | 83k | Bookish rivals-to-lovers |
| 13 | Her First Love in a Borrowed Kitchen | 629 | 678 | fiction | 4.99 | ~14–16 | 78k | Second-chance romance volume |
| 14 | The Bone Beneath the Honey | 634 | — | fiction | 4.99 | ~14–16 | 65k | Cozy mystery / KU |
| 15 | When the Lamp Flickers | 632 | — | fiction | 4.99 | ~14–16 | 65k | Historical whodunit |
| 16 | The Women Codebreakers of WWII | 282 | — | fiction | 4.99 | ~14–16 | 75k | WWII women’s fiction (**shorten title**) |
| 17 | The Rules of Loving Gideon Shaw | 628 | 616 | fiction | 4.99 | ~14–16 | 80k | Coastal romance |
| 18 | The Love Letters of the Aubert Estate | 627 | 656 | fiction | 4.99 | ~14–16 | 81k | Escapist Provence romance |
| 19 | The Ember Bond | 707 | — | fiction | 4.99 | ~14–16 | 85k | Dragon-bond / romantasy adjacent |
| 20 | The Scholar in the Lantern’s Sight | 615 | — | fiction | 4.99 | ~14–16 | 85k | Academy fantasy + series potential |

---

## BATCH 2026-12-14 — ranks 21–40

Screen: structural PASS + cover + ≥15k (`tmp/kdp-money-priority/BATCH2-SCREEN-2026-12-14.txt`).  
Weighted for 2026 ebook demand: romantasy/romance → psych thriller/gothic → fantasy/sci-fi hooks.

| Rank | Title | Draft | Catalog | Bucket | Ebook $ | Words | Why |
|---:|---|---:|---:|---|---:|---:|---|
| 21 | Fated Threads | 212 | 316 | fiction | 4.99 | 84k | Romantasy / BookTok |
| 22 | The Last Dragonbinder | 613 | — | fiction | 4.99 | 90k | Dragon fantasy / series |
| 23 | The Library of Stolen Endings | 714 | — | fiction | 4.99 | 88k | Bookish fantasy |
| 24 | The Echo of Us | 254 | — | fiction | 4.99 | 80k | Emotional contemporary romance |
| 25 | The Lovers of the Thirteenth Tower | 106 | 251 | fiction | 4.99 | 78k | Time-travel romance |
| 26 | Love Letters from a Restless House | 718 | — | fiction | 4.99 | 78k | Contemporary romance |
| 27 | Loving LIRA Is a Crime | 28 | — | fiction | 4.99 | 76k | Forbidden-love trope |
| 28 | Love Beyond Algorithms | 75 | — | fiction | 4.99 | 71k | Tech + romance crossover |
| 29 | Influencer Cult Wellness Retreat Mystery | 515 | — | fiction | 4.99 | 64k | Psych thriller (**shorten title**) |
| 30 | An Inheritance of Bleeding Rooms | 635 | 658 | fiction | 4.99 | 67k | Gothic horror / suspense |
| 31 | The City That Edits You | 640 | 626 | fiction | 4.99 | 80k | Cyberpunk noir |
| 32 | The Faces in the Ad-Grid | 709 | 713 | fiction | 4.99 | 66k | Near-future tech thriller |
| 33 | The Beacon Among the Buried Ships | 639 | 590 | fiction | 4.99 | 80k | Space mystery |
| 34 | Contraband Constellations | 716 | 710 | fiction | 4.99 | 78k | Emotional sci-fi |
| 35 | Corn Silk in the Wound | 637 | — | fiction | 4.99 | 69k | Folk horror niche |
| 36 | A Nursery for the Missing | 638 | — | fiction | 4.99 | 65k | Psychological horror |
| 37 | Secrets of Hollowmere Hall | 712 | — | fiction | 4.99 | 65k | Gothic / haunted hall |
| 38 | The Unnamed Gate of Auvine | 612 | — | fiction | 4.99 | 96k | Epic fantasy / series |
| 39 | The Loom Beneath Stormkeep | 614 | — | fiction | 4.99 | 90k | Elemental + rebellion |
| 40 | Where the Phoenixes Keep Time | 262 | — | fiction | 4.99 | 87k | Heir / clockwork fantasy |

Held off this batch (failed structural): Luna Ortiz (#724), Where the Trees Keep Time (#723) — short final chapters.

**Full upload packs / paste sheets:** `tmp/kdp-money-priority/`  
Each folder has `KDP-PASTE-ALL.txt` + **`D2D-PASTE-ALL.txt`** (+ EPUB/cover when packs exported).  
Also: `D2D-UPLOAD-STEPS.txt`, `START-HERE.txt` (batch dates listed).  
Fiction files also under `tmp/kdp-upload-now/`.  
Regenerate paste sheets only: `node script/run-tsx.mjs script/export-kdp-money-priority-sheets.ts`

---

## QUALITY HOLD (do not upload yet)

| Title | Draft | Catalog | Why held |
|---|---:|---:|---|
| **The Complete Home Electrical Wiring Guide** | 675 | 665 | Structural FAIL: chapters 6–12 missing required illustrations; underfilled pages. Still the top money *candidate* after art is fixed + licensed electrician skim + front-matter disclaimer. |

Also kept off this list on purpose: GLP-1 / perimenopause / anxiety / ADHD / dopamine clinical titles (claim risk), coloring books (no printable art in EPUB), incomplete schoolbooks.

---

## Fields every store needs (KDP + Apple + Google + Kobo/D2D)

For **each** book, fill these (full values are in `shared/kdpMoneyPriority.ts` and each paste sheet):

| Field | KDP | Apple Books | Google Play | Kobo / Draft2Digital |
|---|---|---|---|---|
| Title (+ subtitle if used) | Yes | Yes | Yes | Yes |
| Author / imprint | Yes (person/imprint — never a URL) | Yes | Yes | Yes |
| Description / blurb | Yes (HTML ok on KDP) | Yes | Yes | Yes |
| Categories (2–3) | Amazon browse paths | Apple categories | Google categories | **BISAC** codes |
| Keywords (7 on KDP) | Exactly 7 slots | fewer / tags | keywords | 7–10 keywords |
| Language | English | English | English | English |
| Audience / age | Adult 18–100 (fiction/how-to here) | Age band | Age band | Age band |
| Sexually explicit | No | — | — | — |
| List price (ebook + print if any) | Yes | Yes | Yes | Yes |
| Manuscript | EPUB (separate from cover) | EPUB | EPUB | EPUB |
| Cover | Front-only JPG 1600×2560+ | JPG/PNG | JPG | JPG |
| Paperback interior | PDF | — | — | print via Ingram if used |
| Paperback cover | Cover Creator **or** wrap PDF | — | — | wrap PDF if print |
| AI disclosure | **Required** (text + images) | disclose if asked | disclose if asked | disclose if asked |
| DRM | Yes recommended on KDP | store default | store default | often DRM-free on Kobo |
| ISBN | Optional ebook | Recommended wide | Recommended | Recommended for wide |
| Previously published | Yes — use EbookGamez pub date | same | same | same |
| Disclaimer | Front matter for DIY/cookbook | same | same | same |

### KDP file separation (non-negotiable)

1. **Manuscript slot** → EPUB (`UPLOAD-1-MANUSCRIPT.epub`) with OPF `cover-image` (no `cover.xhtml` page).  
2. **Cover slot** → front-only JPG (`UPLOAD-2-COVER.jpg`).  
3. Paperback is a **third** path (interior PDF + wrap or Cover Creator).

### Suggested defaults (fiction)

- Royalty 70% · ebook **$4.99** · DRM Yes · AI text/images disclose Yes · Low-content No

### Suggested defaults (high-intent how-to)

- Royalty 70% where price is $2.99–$9.99 · ebook **$7.99–$9.99** · paperback **$15.99–$19.99** · paste `requiredDisclaimer` into front matter

---

## Pre-upload checklist (every money-priority book)

1. Quality screen still passes (re-run `node script/run-tsx.mjs script/audit-one-draft.ts <id> --structural-only` after any content change).  
2. Cover filename + title match the KDP form.  
3. Exactly 7 keywords; 2–3 categories.  
4. AI disclosure checked.  
5. How-to: disclaimer in **manuscript**, not only the Amazon description.  
6. Women Codebreakers: use short listing title + subtitle.  
7. Cookbooks: no unsourced disease claims.

---

## Regenerate full packs (EPUB + covers + paste sheets)

```bash
node script/run-tsx.mjs script/export-kdp-money-priority-packs.ts
```

Optional: `--only=1,2,3` for selected ranks.  
Output per book: `UPLOAD-1-MANUSCRIPT.epub`, `UPLOAD-2-COVER.jpg`, `KDP-PASTE-ALL.txt`, plus `ebook/` and `paperback/` helpers.
