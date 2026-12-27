/**
 * Zero-cost Library Title Audit & Persistent Reminder Store.
 *
 * Scans all non-classic, non-educational books in draft_ebooks for:
 *  1. Trademark / franchise risks (e.g., "Forgotten Realms")
 *  2. Major bestseller lookalikes (e.g., "The Midnight Librarian" vs "The Midnight Library")
 *  3. Verified exact & crowded market collisions from Amazon/Goodreads/B&N/Penguin research
 *  4. Truncated / mid-word cut-off / keyword-stuffed titles that KDP/D2D flag
 *  5. Internal exact/near-duplicate titles (respecting extended subtitles as distinct books)
 *  6. Optional free public catalog lookup: Open Library, Google Books, Amazon,
 *     Barnes & Noble, Goodreads, Apple Books, Internet Archive, Library of Congress
 *
 * Results are stored in app_settings (key = "title_adjustment_reminders") so Content Studio
 * and Cover Review load instantly at $0 API cost. Titles change only after the user
 * reviews them in the title window and clicks Apply.
 */
import { sql } from "drizzle-orm";
import { db } from "./storage";
import { draftEbooks } from "@shared/schema";
import { isEducationalDraft } from "@shared/educationalBookQuality";
import { isRetiredDuplicateStatus } from "@shared/retiredDuplicateDraft";
import {
  TITLE_CATALOG_COUNT,
  catalogSourceLabel,
  checkTitleOriginality,
  isClassicOrPublicDomainGenre,
  isOwnCatalogAuthor,
  normalizeTitleForOriginality,
} from "./titleOriginality";

export type TitleRiskLevel = "high" | "review";

export type TitleReminderReasonCode =
  | "trademark_risk"
  | "bestseller_lookalike"
  | "exact_market_collision"
  | "similar_market_title"
  | "truncated_or_keyword_stuffed"
  | "internal_duplicate"
  | "external_catalog_match";

export interface TitleReminderItem {
  draftId: number;
  title: string;
  genre: string;
  status: string;
  risk: TitleRiskLevel;
  reasonCode: TitleReminderReasonCode;
  reason: string;
  matchedExternal?: string;
  flaggedAt: string;
}

export interface TitleAuditStore {
  scannedAt: string;
  totalScanned: number;
  items: TitleReminderItem[];
  dismissedDraftIds: number[];
  scanScope: "deterministic_and_verified" | "partial_external_catalog" | "full_external_catalog";
  onlineResearch?: {
    completedAt: string;
    requestedTitles: number;
    checkedTitles: number;
    checkedBothCatalogs: number;
    failedTitles: number;
    partialTitles: number;
    sourcesChecked: string[];
  };
}

const SETTINGS_KEY = "title_adjustment_reminders";

const TRADEMARK_RULES: Array<{ phrase: string; owner: string }> = [
  { phrase: "forgotten realms", owner: "Wizards of the Coast / D&D trademark" },
  { phrase: "dungeons and dragons", owner: "Wizards of the Coast trademark" },
  { phrase: "harry potter", owner: "Warner Bros. / J.K. Rowling trademark" },
  { phrase: "hogwarts", owner: "Warner Bros. / J.K. Rowling trademark" },
  { phrase: "middle earth", owner: "Middle-earth Enterprises trademark" },
  { phrase: "star wars", owner: "Lucasfilm / Disney trademark" },
  { phrase: "hunger games", owner: "Lionsgate / Scholastic trademark" },
  { phrase: "percy jackson", owner: "Disney / Rick Riordan trademark" },
  { phrase: "game of thrones", owner: "HBO / George R.R. Martin trademark" },
  { phrase: "minecraft", owner: "Mojang / Microsoft trademark" },
  { phrase: "pokemon", owner: "Nintendo / The Pokemon Company trademark" },
];

const HIGH_RISK_MARKET_COLLISIONS: Array<{
  needle: string;
  reasonCode: "bestseller_lookalike" | "exact_market_collision";
  reason: string;
  matchedExternal: string;
}> = [
  {
    needle: "the midnight librarian",
    reasonCode: "bestseller_lookalike",
    reason: "Very close to Matt Haig's mega-bestseller 'The Midnight Library' (search burial / lookalike risk)",
    matchedExternal: "The Midnight Library (Matt Haig)",
  },
  {
    needle: "thornwood academy",
    reasonCode: "exact_market_collision",
    reason: "Exact match to L.J. Swallow's published fantasy series 'Thornwood Academy'",
    matchedExternal: "Thornwood Academy (L.J. Swallow)",
  },
  {
    needle: "the beekeepers secret",
    reasonCode: "exact_market_collision",
    reason: "Exact match to Josephine Moon's traditionally published novel 'The Beekeeper's Secret'",
    matchedExternal: "The Beekeeper's Secret (Josephine Moon)",
  },
  {
    needle: "the lighthouse keepers promise",
    reasonCode: "exact_market_collision",
    reason: "Exact match to published novel 'The Lighthouse Keeper's Promise' on Barnes & Noble",
    matchedExternal: "The Lighthouse Keeper's Promise (London James)",
  },
  {
    needle: "the house on briar lane",
    reasonCode: "exact_market_collision",
    reason: "Exact match on Amazon ('The House on Briar Lane') plus 'The House on Briarwood Lane'",
    matchedExternal: "The House on Briar Lane (Amazon)",
  },
  {
    needle: "time travelers heart",
    reasonCode: "bestseller_lookalike",
    reason: "Exact match on Amazon (Bryan McAskill) and close to 'The Time Traveler's Wife'",
    matchedExternal: "Time Traveler's Heart (Bryan McAskill) / The Time Traveler's Wife",
  },
  {
    needle: "the clockwork forest",
    reasonCode: "exact_market_collision",
    reason: "Exact match to Doug MacLeod's Penguin Books children's novel 'The Clockwork Forest'",
    matchedExternal: "The Clockwork Forest (Doug MacLeod, Penguin)",
  },
  {
    needle: "the neighbors lie",
    reasonCode: "bestseller_lookalike",
    reason: "Near-exact match to Blake Pierce's 'A Neighbor's Lie' and Parker Vale's 'The Neighbor Lied'",
    matchedExternal: "A Neighbor's Lie (Blake Pierce)",
  },
  {
    needle: "the memory merchant",
    reasonCode: "exact_market_collision",
    reason: "Matches published 'The Memory Merchant' and Amazon's 'The Memory Merchants'",
    matchedExternal: "The Memory Merchants (Jamie Wilson / Rex Lorian)",
  },
  {
    needle: "the house that remembers",
    reasonCode: "exact_market_collision",
    reason: "Exact match to 'The House That Remembers' (Dan Sweeney) and 'The House That Remembers You'",
    matchedExternal: "The House That Remembers (Dan Sweeney)",
  },
  {
    needle: "the echo of us",
    reasonCode: "bestseller_lookalike",
    reason: "Near-exact match to multiple published novels titled 'Echoes of Us'",
    matchedExternal: "Echoes of Us (Joy Jordan-Lake / Aaron McLean)",
  },
  {
    needle: "the subscription society",
    reasonCode: "exact_market_collision",
    reason: "Exact match to Javvad Malik's published book 'The Subscription Society'",
    matchedExternal: "The Subscription Society (Javvad Malik)",
  },
  {
    needle: "the women codebreakers of wwii",
    reasonCode: "exact_market_collision",
    reason: "Very close to 'Women Code Breakers: The Best Kept Secret of WWII' (Elise Baker)",
    matchedExternal: "Women Code Breakers: The Best Kept Secret of WWII (Elise Baker)",
  },
];

const MODERATE_MARKET_OVERLAPS: Array<{
  needle: string;
  reason: string;
  matchedExternal: string;
}> = [
  {
    needle: "dancing in the rain at midnight",
    reason: "Close to Julia Quinn's 'Dancing at Midnight' and multiple 'Dancing in the Rain' titles",
    matchedExternal: "Dancing at Midnight (Julia Quinn)",
  },
  {
    needle: "fated threads",
    reason: "Matches web-novel title 'Fated Threads' and crowded 'Threads of Fate' listings",
    matchedExternal: "Fated Threads (NovelFlow)",
  },
  {
    needle: "love in extra innings",
    reason: "Overlaps with several existing 'Extra Innings' sports romance books and series",
    matchedExternal: "Extra Innings romance series (Amazon)",
  },
  {
    needle: "forbidden chemistry",
    reason: "Matches existing romance title 'Forbidden Chemistry' online",
    matchedExternal: "Forbidden Chemistry (DreamPress)",
  },
  {
    needle: "love beyond algorithms",
    reason: "Very close to 'The Love Algorithm' (Claudia Carroll / Kenzie Cox) and 'Love Is an Algorithm'",
    matchedExternal: "The Love Algorithm (Claudia Carroll)",
  },
  {
    needle: "the dollmakers workshop",
    reason: "Matches 'The Dollmaker's Workshop' online and close to 'The Dollmaker' / 'The Dollmakers'",
    matchedExternal: "The Dollmaker (Nina Allan) / The Dollmakers (Lynn Buchanan)",
  },
  {
    needle: "harvest moon rising",
    reason: "Close to 'Harvest Moon' (Denise Hunter) and 'Harvest Moon (Wolf Moon Rising)'",
    matchedExternal: "Harvest Moon (Denise Hunter / Sam Burns)",
  },
  {
    needle: "secrets of hollowmere hall",
    reason: "Similar pattern to 'The Secrets of Hartwood Hall' (Katie Lumsden) and 'Secrets of Rose Briar Hall'",
    matchedExternal: "The Secrets of Hartwood Hall (Katie Lumsden)",
  },
  {
    needle: "the weaver of storms",
    reason: "Close to Lauryn Hamilton Murray's 'Heir of Storms (Storm Weaver #1)'",
    matchedExternal: "Storm Weaver series (Lauryn Hamilton Murray)",
  },
  {
    needle: "the ember bond",
    reason: "Very close to 'The Bond of Ember' (Viola Nichols) and 'The Bonded Ember' (Aria Linden)",
    matchedExternal: "The Bond of Ember (Viola Nichols)",
  },
  {
    needle: "the alchemists heir",
    reason: "Matches existing 'The Alchemist's Heir' book and active web presence",
    matchedExternal: "The Alchemist's Heir",
  },
  {
    needle: "the clockmakers heir",
    reason: "Matches online title and very close to Kate Morton's bestselling 'The Clockmaker's Daughter'",
    matchedExternal: "The Clockmaker's Daughter (Kate Morton)",
  },
  {
    needle: "the forgotten pantheon",
    reason: "Matches active comic and web-novel title 'Forgotten Pantheon'",
    matchedExternal: "Forgotten Pantheon (WebNovel / GlobalComix)",
  },
  {
    needle: "captain whiskers",
    reason: "'Captain Whiskers' is an existing published children's book by Jeremy Strong",
    matchedExternal: "Captain Whiskers (Jeremy Strong)",
  },
  {
    needle: "the secret library under the stairs",
    reason: "Close to Amanda James's 'The Secret Library' (though 'Under the Stairs' helps differentiate)",
    matchedExternal: "The Secret Library (Amanda James)",
  },
  {
    needle: "the last upload",
    reason: "Close to 'The Last Memory Upload' and 'Upload' (Mark McClelland)",
    matchedExternal: "The Last Memory Upload / Upload",
  },
  {
    needle: "the last transmission",
    reason: "Multiple sci-fi novels share 'The Last Transmission' as a main title",
    matchedExternal: "The Last Transmission (Carter Woods)",
  },
  {
    needle: "afterlight",
    reason: "'Afterlight' is a published novel title by Jaap Robben and Tana Welsummer",
    matchedExternal: "Afterlight (Jaap Robben)",
  },
  {
    needle: "the anxiety toolkit",
    reason: "Exact match to Dr. Alice Boyes's bestselling psychology book 'The Anxiety Toolkit'",
    matchedExternal: "The Anxiety Toolkit (Alice Boyes)",
  },
  {
    needle: "the 5 minute reset",
    reason: "Matches existing self-help title 'The 5-Minute Reset' on Amazon",
    matchedExternal: "The 5-Minute Reset (Amazon)",
  },
  {
    needle: "when the stars go dark",
    reason: "Exact match to Paula McLain's bestselling novel 'When the Stars Go Dark'",
    matchedExternal: "When the Stars Go Dark (Paula McLain)",
  },
  {
    needle: "one more chapter",
    reason: "Matches existing romance/bookish titles named 'One More Chapter' (and HarperCollins imprint)",
    matchedExternal: "One More Chapter",
  },
  {
    needle: "the forgotten kingdom",
    reason: "Exact match to Signe Pike's published historical fantasy novel 'The Forgotten Kingdom'",
    matchedExternal: "The Forgotten Kingdom (Signe Pike)",
  },
  {
    needle: "shadows of the fae court",
    reason: "Crowded romantasy title phrasing close to multiple 'Fae Court' series on Amazon",
    matchedExternal: "Fae Court romantasy listings",
  },
];

function stripApostrophesForMatch(title: string): string {
  return normalizeTitleForOriginality((title || "").replace(/['’]/g, ""));
}

/**
 * Detect truncated, mid-word cut-off, or keyword-stuffed titles that KDP / D2D metadata review flags.
 */
export function detectTruncatedOrStuffedTitle(title: string): string | null {
  const t = (title || "").trim();
  if (!t) return null;

  // Ends with an abrupt 1-letter word after a preposition/conjunction (e.g. "...About Social M", "...and F")
  if (t.length >= 60 && /\s+[A-Z]$/.test(t) && !/\b(I|V|X|II|III|IV|VI|VII|VIII|IX|XI)\b$/.test(t)) {
    return "Title appears cut off mid-word at the end (KDP/D2D metadata risk)";
  }

  // Known truncated pattern or ends with trailing punctuation / dangling preposition
  if (
    t.length >= 65 &&
    /\b(and|or|of|the|a|an|in|on|for|with|about|to|at|from|by|where|inside|set)\s*$/i.test(t)
  ) {
    return "Title ends abruptly on a dangling word (appears truncated)";
  }

  // Classic 80-char DB truncation cut-off (exact ~78-82 chars with no colon separator and descriptive blurb text run together)
  if (
    t.length >= 78 &&
    t.length <= 82 &&
    !t.includes(":") &&
    !/[.!?]$/.test(t) &&
    /\b(a|an)\s+(historical|psychological|near-future|modern|complete|comprehensive|ultimate|practical|definitive)\b/i.test(t)
  ) {
    return "Title appears cut off at 80 characters with run-on subtitle text (KDP/D2D metadata risk)";
  }

  // Overly long title without a clean subtitle colon (keyword-stuffing risk)
  if (t.length > 95 && !t.includes(":")) {
    return "Title is over 95 characters without a subtitle separator (KDP keyword-stuffing risk)";
  }

  return null;
}

/**
 * Run deterministic + verified market collision evaluation on a single draft title ($0 cost).
 */
/** School / textbook / schoolbook titles are standard course names and stay off the reminder list. */
export function isEducationalTitleAuditDraft(opts: {
  genre?: string | null;
  description?: string | null;
}): boolean {
  if (isEducationalDraft(opts)) return true;
  const genre = (opts.genre || "").trim().toLowerCase();
  return genre.includes("education") || genre.includes("schoolbook");
}

export function evaluateSingleTitleDeterministic(draft: {
  id: number;
  title: string | null;
  genre: string | null;
  status: string | null;
  description?: string | null;
}): TitleReminderItem | null {
  const title = (draft.title || "").trim();
  const genre = (draft.genre || "General").trim();
  const status = (draft.status || "draft").trim();
  if (!title || isClassicOrPublicDomainGenre(genre) || isEducationalTitleAuditDraft(draft)) return null;

  const norm = stripApostrophesForMatch(title);
  const now = new Date().toISOString();

  // 1. Trademark risk (highest priority)
  for (const tm of TRADEMARK_RULES) {
    if (norm.includes(tm.phrase)) {
      return {
        draftId: draft.id,
        title,
        genre,
        status,
        risk: "high",
        reasonCode: "trademark_risk",
        reason: `Contains trademarked phrase "${tm.phrase}" (${tm.owner})`,
        matchedExternal: tm.owner,
        flaggedAt: now,
      };
    }
  }

  // 2. Truncated or keyword-stuffed title (KDP rejection risk)
  const truncReason = detectTruncatedOrStuffedTitle(title);
  if (truncReason) {
    return {
      draftId: draft.id,
      title,
      genre,
      status,
      risk: "high",
      reasonCode: "truncated_or_keyword_stuffed",
      reason: truncReason,
      flaggedAt: now,
    };
  }

  // 3. Verified exact market collision / major bestseller lookalike
  for (const hit of HIGH_RISK_MARKET_COLLISIONS) {
    if (norm === hit.needle || norm.startsWith(`${hit.needle} `) || norm.includes(hit.needle)) {
      return {
        draftId: draft.id,
        title,
        genre,
        status,
        risk: "high",
        reasonCode: hit.reasonCode,
        reason: hit.reason,
        matchedExternal: hit.matchedExternal,
        flaggedAt: now,
      };
    }
  }

  // 4. Verified moderate / crowded market overlap
  for (const hit of MODERATE_MARKET_OVERLAPS) {
    if (norm === hit.needle || norm.startsWith(`${hit.needle} `)) {
      return {
        draftId: draft.id,
        title,
        genre,
        status,
        risk: "review",
        reasonCode: "similar_market_title",
        reason: hit.reason,
        matchedExternal: hit.matchedExternal,
        flaggedAt: now,
      };
    }
  }

  return null;
}

/** Drop our own Damond Morris / EbookGamez catalog hits from a saved reminder. */
export function stripOwnAuthorReminder(item: TitleReminderItem): TitleReminderItem | null {
  const keepPart = (part: string) => part.trim() && !isOwnCatalogAuthor([], part);
  const reason = (item.reason || "")
    .split(/\s*;\s*/)
    .filter(keepPart)
    .join("; ")
    .trim();
  const matchedExternal = (item.matchedExternal || "")
    .split(/\s*\|\s*/)
    .filter(keepPart)
    .join(" | ")
    .trim();

  if (!reason) return null;

  return {
    ...item,
    reason,
    matchedExternal: matchedExternal || undefined,
  };
}

export function stripOwnAuthorReminders(items: TitleReminderItem[]): TitleReminderItem[] {
  return items
    .map((item) => stripOwnAuthorReminder(item))
    .filter((item): item is TitleReminderItem => Boolean(item));
}

export function stripEducationalReminders(
  items: TitleReminderItem[],
  educationalDraftIds?: Set<number>,
): TitleReminderItem[] {
  return items.filter((item) => {
    if (educationalDraftIds?.has(item.draftId)) return false;
    return !isEducationalTitleAuditDraft({ genre: item.genre });
  });
}

async function loadEducationalTitleAuditDraftIds(): Promise<Set<number>> {
  const rows = await db
    .select({
      id: draftEbooks.id,
      genre: draftEbooks.genre,
      description: draftEbooks.description,
    })
    .from(draftEbooks);
  return new Set(rows.filter((row) => isEducationalTitleAuditDraft(row)).map((row) => row.id));
}

async function ensureAppSettingsTable(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app_settings (
      key text PRIMARY KEY,
      value text NOT NULL,
      updated_at timestamp NOT NULL DEFAULT now()
    )
  `);
}

export async function loadTitleAuditStore(): Promise<TitleAuditStore | null> {
  try {
    await ensureAppSettingsTable();
    const res = await db.execute(
      sql`SELECT value FROM app_settings WHERE key = ${SETTINGS_KEY} LIMIT 1`,
    );
    const row = (res as any)?.rows?.[0];
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value) as TitleAuditStore;
    if (!Array.isArray(parsed.items)) return null;
    const educationalDraftIds = await loadEducationalTitleAuditDraftIds();
    const items = stripEducationalReminders(stripOwnAuthorReminders(parsed.items), educationalDraftIds);
    const store: TitleAuditStore = {
      scannedAt: parsed.scannedAt || new Date().toISOString(),
      totalScanned: Number(parsed.totalScanned) || 0,
      items,
      dismissedDraftIds: Array.isArray(parsed.dismissedDraftIds) ? parsed.dismissedDraftIds : [],
      scanScope: parsed.scanScope || "deterministic_and_verified",
      onlineResearch: parsed.onlineResearch,
    };
    if (JSON.stringify(items) !== JSON.stringify(parsed.items)) {
      await saveTitleAuditStore(store);
    }
    return store;
  } catch (err) {
    console.error("[TitleAudit] Failed to load saved reminders:", err);
    return null;
  }
}

export async function saveTitleAuditStore(store: TitleAuditStore): Promise<void> {
  await ensureAppSettingsTable();
  const payload = JSON.stringify(store);
  await db.execute(sql`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (${SETTINGS_KEY}, ${payload}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `);
}

/**
 * Dismiss or restore a reminder for a specific draft ID.
 */
export async function dismissTitleReminder(draftId: number, dismiss = true): Promise<TitleAuditStore> {
  const existing = (await loadTitleAuditStore()) || (await runLibraryTitleAudit({ includeExternalCatalog: false }));
  const set = new Set<number>(existing.dismissedDraftIds || []);
  if (dismiss) set.add(draftId);
  else set.delete(draftId);
  const updated: TitleAuditStore = {
    ...existing,
    dismissedDraftIds: [...set],
  };
  await saveTitleAuditStore(updated);
  return updated;
}

/**
 * Remove retitled draft IDs from the saved reminder list after a successful rename.
 */
export async function clearTitleRemindersForDrafts(draftIds: number[]): Promise<void> {
  if (draftIds.length === 0) return;
  const existing = await loadTitleAuditStore();
  if (!existing) return;
  const idSet = new Set(draftIds);
  const updated: TitleAuditStore = {
    ...existing,
    items: existing.items.filter((item) => !idSet.has(item.draftId)),
    dismissedDraftIds: existing.dismissedDraftIds.filter((id) => !idSet.has(id)),
  };
  await saveTitleAuditStore(updated);
}

/**
 * Drop or refresh saved title-adjustment reminders so Cover Review follows the
 * current draft title after a rename, including titles changed outside the workshop.
 */
export async function reconcileTitleRemindersWithCurrentDrafts(): Promise<TitleAuditStore | null> {
  const existing = await loadTitleAuditStore();
  if (!existing) return null;
  const { reconcileRemindersWithCurrentTitles } = await import("./coverReviewFollowThrough");
  const drafts = await db
    .select({
      id: draftEbooks.id,
      title: draftEbooks.title,
      status: draftEbooks.status,
      genre: draftEbooks.genre,
    })
    .from(draftEbooks);
  const reconciled = reconcileRemindersWithCurrentTitles(existing.items, drafts);
  if (reconciled.removedDraftIds.length === 0) {
    const same = reconciled.items.every((item, index) => {
      const previous = existing.items[index];
      return previous
        && previous.draftId === item.draftId
        && previous.title === item.title
        && previous.status === item.status
        && previous.genre === item.genre;
    }) && reconciled.items.length === existing.items.length;
    if (same) return existing;
  }
  const removed = new Set(reconciled.removedDraftIds);
  const updated: TitleAuditStore = {
    ...existing,
    items: reconciled.items,
    dismissedDraftIds: existing.dismissedDraftIds.filter((id) => !removed.has(id)),
  };
  await saveTitleAuditStore(updated);
  return updated;
}

/**
 * Scan all non-classic, non-educational books in draft_ebooks at $0 AI cost and save reminders in app_settings.
 * When includeExternalCatalog is true, checks titles across the eligible
 * library against the public book catalogs and stores in TITLE_CATALOGS.
 */
export type TitleOnlineProgress = {
  requestedTitles: number;
  checkedTitles: number;
  checkedBothCatalogs: number;
  failedTitles: number;
  partialTitles: number;
  sourcesChecked: string[];
};

export async function runLibraryTitleAudit(options?: {
  includeExternalCatalog?: boolean;
  onOnlineProgress?: (progress: TitleOnlineProgress) => void;
}): Promise<TitleAuditStore> {
  const includeExternalCatalog = options?.includeExternalCatalog === true;

  const existing = await loadTitleAuditStore();
  const dismissedDraftIds = existing?.dismissedDraftIds || [];

  const rows = await db
    .select({
      id: draftEbooks.id,
      title: draftEbooks.title,
      genre: draftEbooks.genre,
      status: draftEbooks.status,
      description: draftEbooks.description,
    })
    .from(draftEbooks);

  const eligible = rows.filter(
    (r) =>
      !isRetiredDuplicateStatus(r.status) &&
      !isClassicOrPublicDomainGenre(r.genre) &&
      !isEducationalTitleAuditDraft(r),
  );
  const flaggedById = new Map<number, TitleReminderItem>();
  const now = new Date().toISOString();

  // Pass 1: Deterministic + verified market collision rules ($0, instant)
  for (const draft of eligible) {
    const hit = evaluateSingleTitleDeterministic(draft);
    if (hit) flaggedById.set(draft.id, hit);
  }

  // Pass 2: Internal exact-title duplicates (respecting extended subtitles as distinct books)
  const seenFullTitles = new Map<string, { id: number; title: string }[]>();
  for (const draft of eligible) {
    const normFull = normalizeTitleForOriginality(draft.title || "");
    if (!normFull) continue;
    const arr = seenFullTitles.get(normFull) || [];
    arr.push({ id: draft.id, title: draft.title || "" });
    seenFullTitles.set(normFull, arr);
  }
  for (const [, group] of seenFullTitles.entries()) {
    if (group.length < 2) continue;
    // Flag duplicate copies (keep oldest ID clean unless already flagged)
    const sorted = [...group].sort((a, b) => a.id - b.id);
    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      if (!flaggedById.has(dup.id)) {
        const draftRow = eligible.find((d) => d.id === dup.id)!;
        flaggedById.set(dup.id, {
          draftId: dup.id,
          title: dup.title,
          genre: draftRow.genre || "General",
          status: draftRow.status || "draft",
          risk: "review",
          reasonCode: "internal_duplicate",
          reason: `Exact duplicate of Draft #${sorted[0].id} in your library`,
          matchedExternal: `Draft #${sorted[0].id}: ${sorted[0].title}`,
          flaggedAt: now,
        });
      }
    }
  }

  // Preserve any previously discovered external_catalog_match items whose title hasn't changed
  if (existing && !includeExternalCatalog) {
    const draftTitleById = new Map(eligible.map((d) => [d.id, d]));
    for (const prev of existing.items) {
      if (prev.reasonCode !== "external_catalog_match") continue;
      if (flaggedById.has(prev.draftId)) continue;
      const current = draftTitleById.get(prev.draftId);
      if (current && (current.title || "").trim() === prev.title) {
        flaggedById.set(prev.draftId, {
          ...prev,
          status: current.status || prev.status,
          genre: current.genre || prev.genre,
        });
      }
    }
  }

  let onlineResearch: TitleAuditStore["onlineResearch"] = existing?.onlineResearch;

  // Pass 3 (optional, still $0 AI cost): public catalog and store lookup
  if (includeExternalCatalog) {
    const catalogCandidates = eligible
      .filter((d) => (d.title || "").trim().length >= 4)
      .sort((a, b) => b.id - a.id);

    const onlineCheckedDraftIds = new Set<number>();
    let checkedTitles = 0;
    let checkedBothCatalogs = 0;
    let failedTitles = 0;
    let partialTitles = 0;
    const sourcesChecked = new Set<string>();
    const CONCURRENCY = 2;
    const reportProgress = () => {
      options?.onOnlineProgress?.({
        requestedTitles: catalogCandidates.length,
        checkedTitles,
        checkedBothCatalogs,
        failedTitles,
        partialTitles,
        sourcesChecked: [...sourcesChecked],
      });
    };
    reportProgress();
    for (let i = 0; i < catalogCandidates.length; i += CONCURRENCY) {
      const batch = catalogCandidates.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (draft) => {
          const title = (draft.title || "").trim();
          // Check base title before colon if present, since KDP/Amazon shoppers search main titles
          const baseTitle = title.includes(":") ? title.split(":")[0].trim() : title;
          const queryTitle = baseTitle.length >= 6 ? baseTitle : title;
          try {
            const res = await checkTitleOriginality(queryTitle, {
              genre: draft.genre,
              failClosedOnNetworkError: false,
            });
            const reachableSources = res.sourcesChecked || [];
            for (const source of reachableSources) sourcesChecked.add(source);
            if (reachableSources.length > 0) {
              checkedTitles++;
              onlineCheckedDraftIds.add(draft.id);
            }
            else failedTitles++;
            if (reachableSources.length === TITLE_CATALOG_COUNT) checkedBothCatalogs++;
            else if (reachableSources.length > 0) partialTitles++;
            const foreignCollisions = res.collisions.filter((collision) => !isOwnCatalogAuthor(collision.authors));
            if (foreignCollisions.length > 0) {
              const exact = foreignCollisions.find((c) => c.matchKind === "exact");
              const top = exact || foreignCollisions[0];
              const authorStr = top.authors?.length ? ` by ${top.authors[0]}` : "";
              const catalogLabel = catalogSourceLabel(top.source);
              const onlineReason = `Online catalog match found in ${catalogLabel}: "${top.title}"${authorStr}`;
              const current = flaggedById.get(draft.id);
              if (current) {
                current.risk = exact ? "high" : current.risk;
                current.reason = `${current.reason}; ${onlineReason}`;
                current.matchedExternal = [current.matchedExternal, `${top.title}${authorStr}`]
                  .filter(Boolean)
                  .join(" | ");
                return;
              }
              flaggedById.set(draft.id, {
                draftId: draft.id,
                title,
                genre: draft.genre || "General",
                status: draft.status || "draft",
                risk: exact ? "high" : "review",
                reasonCode: "external_catalog_match",
                reason: `${exact ? "Exact" : "Similar"} ${onlineReason}`,
                matchedExternal: `${top.title}${authorStr}`,
                flaggedAt: now,
              });
            }
          } catch (error) {
            failedTitles++;
            console.warn(`[TitleAudit] Public catalog check failed for draft #${draft.id}:`, error);
          }
        }),
      );
      reportProgress();
    }
    onlineResearch = {
      completedAt: new Date().toISOString(),
      requestedTitles: catalogCandidates.length,
      checkedTitles,
      checkedBothCatalogs,
      failedTitles,
      partialTitles,
      sourcesChecked: [...sourcesChecked],
    };

    if (existing) {
      const currentDraftById = new Map(eligible.map((draft) => [draft.id, draft]));
      for (const previous of existing.items) {
        if (previous.reasonCode !== "external_catalog_match" || flaggedById.has(previous.draftId)) continue;
        if (onlineCheckedDraftIds.has(previous.draftId)) continue;
        const current = currentDraftById.get(previous.draftId);
        if (current && (current.title || "").trim() === previous.title) {
          flaggedById.set(previous.draftId, {
            ...previous,
            status: current.status || previous.status,
            genre: current.genre || previous.genre,
          });
        }
      }
    }
  }

  // Sort: high risk first, then newest draft ID first
  const items = stripEducationalReminders(stripOwnAuthorReminders([...flaggedById.values()])).sort((a, b) => {
    if (a.risk !== b.risk) return a.risk === "high" ? -1 : 1;
    return b.draftId - a.draftId;
  });

  const store: TitleAuditStore = {
    scannedAt: now,
    totalScanned: eligible.length,
    items,
    dismissedDraftIds,
    scanScope: includeExternalCatalog
      ? onlineResearch?.requestedTitles === eligible.filter((d) => (d.title || "").trim().length >= 4).length &&
        onlineResearch.checkedBothCatalogs === onlineResearch.requestedTitles &&
        onlineResearch.failedTitles === 0
        ? "full_external_catalog"
        : "partial_external_catalog"
      : "deterministic_and_verified",
    onlineResearch,
  };
  await saveTitleAuditStore(store);
  return store;
}
