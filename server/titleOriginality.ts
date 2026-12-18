/**
 * External title originality checks (Open Library + Google Books).
 * Classic / public-domain catalog titles are exempt when genre starts with "Classic".
 * AI-authored EbookGamez titles must not exactly (or nearly) match an existing published book.
 */
export type ExternalTitleHit = {
  source: "openlibrary" | "googlebooks";
  title: string;
  authors: string[];
  year?: number | null;
  matchKind: "exact" | "near";
};

export type TitleOriginalityResult = {
  ok: boolean;
  title: string;
  normalized: string;
  collisions: ExternalTitleHit[];
  checkedAt: string;
  sourcesChecked?: string[];
  sourceErrors?: string[];
  error?: string;
};

export type RelatedTitleResearchResult = {
  titles: string[];
  successfulSearches: number;
  sourcesChecked: string[];
  queryCount: number;
  errors: string[];
};

export function normalizeTitleForOriginality(title: string): string {
  return (title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Genres we publish as public-domain reprints — skip external collision blocking. */
export function isClassicOrPublicDomainGenre(genre: string | null | undefined): boolean {
  const g = (genre || "").trim().toLowerCase();
  return g.startsWith("classic");
}

function wordSet(normalized: string): Set<string> {
  return new Set(normalized.split(" ").filter((w) => w.length > 2));
}

const COMMON_TITLE_WORDS = new Set([
  "a", "an", "and", "at", "by", "for", "from", "in", "into", "of", "on",
  "or", "the", "to", "with", "your",
]);

function hasSharedSignaturePhrase(a: string, b: string): boolean {
  const signatureTerms = (value: string) =>
    normalizeTitleForOriginality(value)
      .split(" ")
      .filter((word) => word.length > 2 && !COMMON_TITLE_WORDS.has(word));
  const left = signatureTerms(a);
  const right = signatureTerms(b);
  if (left.length < 3 || right.length < 3) return false;

  const rightTrigrams = new Set(
    right.slice(0, -2).map((_, index) => right.slice(index, index + 3).join(" ")),
  );
  for (let index = 0; index <= left.length - 3; index++) {
    const phrase = left.slice(index, index + 3);
    if (
      phrase.join("").length >= 18 &&
      phrase.some((word) => word.length >= 7) &&
      rightTrigrams.has(phrase.join(" "))
    ) {
      return true;
    }
  }
  return false;
}

export function classifyTitleMatch(ours: string, theirs: string): "exact" | "near" | null {
  const a = normalizeTitleForOriginality(ours);
  const b = normalizeTitleForOriginality(theirs);
  if (!a || !b) return null;
  if (a === b) return "exact";
  // Plural / tiny variant: "star whale" vs "star whales"
  if (a.replace(/s\b/g, "") === b.replace(/s\b/g, "") && a.length >= 10) return "near";
  if (a.length >= 10 && (b.includes(a) || a.includes(b))) return "near";
  if (hasSharedSignaturePhrase(a, b)) return "near";
  const aw = wordSet(a);
  const bw = [...wordSet(b)];
  if (aw.size < 3) return null;
  const hit = bw.filter((w) => aw.has(w)).length;
  if (hit >= Math.min(aw.size, 4) && hit / aw.size >= 0.8) return "near";
  return null;
}

async function searchOpenLibrary(title: string): Promise<ExternalTitleHit[]> {
  const url =
    "https://openlibrary.org/search.json?title=" +
    encodeURIComponent(title) +
    "&limit=25";
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Open Library returned HTTP ${r.status}`);
  const j = (await r.json()) as {
    docs?: Array<{ title?: string; author_name?: string[]; first_publish_year?: number }>;
  };
  const hits: ExternalTitleHit[] = [];
  for (const d of j.docs || []) {
    const kind = classifyTitleMatch(title, d.title || "");
    if (!kind) continue;
    hits.push({
      source: "openlibrary",
      title: d.title || "",
      authors: d.author_name || [],
      year: d.first_publish_year ?? null,
      matchKind: kind,
    });
  }
  return hits;
}

async function searchGoogleBooks(title: string): Promise<ExternalTitleHit[]> {
  const url =
    "https://www.googleapis.com/books/v1/volumes?q=intitle:" +
    encodeURIComponent(title) +
    "&maxResults=40";
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Google Books returned HTTP ${r.status}`);
  const j = (await r.json()) as {
    items?: Array<{
      volumeInfo?: { title?: string; authors?: string[]; publishedDate?: string };
    }>;
  };
  const hits: ExternalTitleHit[] = [];
  for (const item of j.items || []) {
    const info = item.volumeInfo || {};
    const kind = classifyTitleMatch(title, info.title || "");
    if (!kind) continue;
    const year = info.publishedDate ? parseInt(info.publishedDate.slice(0, 4), 10) : null;
    hits.push({
      source: "googlebooks",
      title: info.title || "",
      authors: info.authors || [],
      year: Number.isFinite(year) ? year : null,
      matchKind: kind,
    });
  }
  return hits;
}

/**
 * Search public book catalogs for titles related to the upcoming idea before
 * paying for title generation. The final per-title originality check remains
 * necessary because search indexes are incomplete and the model can ignore
 * supplied examples.
 */
export async function researchRelatedBookTitles(
  queries: string[],
  limitPerSource = 20,
): Promise<RelatedTitleResearchResult> {
  const cleanQueries = [...new Set(
    queries.map((query) => query.trim()).filter((query) => query.length >= 3),
  )].slice(0, 4);
  if (cleanQueries.length === 0) {
    throw new Error("At least one topic or seasonal search term is required for title presearch.");
  }

  const requests = cleanQueries.flatMap((query) => [
    {
      source: "Open Library",
      url: `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limitPerSource}&fields=title`,
    },
    {
      source: "Google Books",
      url: `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=${limitPerSource}`,
    },
  ]);
  const results = await Promise.allSettled(
    requests.map(async ({ source, url }) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`${source} returned HTTP ${response.status}`);
      const data = await response.json() as {
        docs?: Array<{ title?: string }>;
        items?: Array<{ volumeInfo?: { title?: string } }>;
      };
      return [
        ...(data.docs || []).map((item) => item.title || ""),
        ...(data.items || []).map((item) => item.volumeInfo?.title || ""),
      ];
    }),
  );

  const titles = new Set<string>();
  let successfulSearches = 0;
  const sourcesChecked = new Set<string>();
  const errors: string[] = [];
  for (let index = 0; index < results.length; index++) {
    const result = results[index];
    const request = requests[index];
    if (result.status === "fulfilled") {
      successfulSearches++;
      sourcesChecked.add(request.source);
      for (const title of result.value) {
        const cleaned = title.trim();
        if (cleaned) titles.add(cleaned);
      }
    } else {
      errors.push(`${request.source}: ${result.reason?.message || String(result.reason)}`);
    }
  }

  if (successfulSearches === 0) {
    throw new Error(
      `Could not presearch public book catalogs, so title generation was not started. ${errors[0] || ""}`.trim(),
    );
  }
  if (errors.length > 0) {
    console.warn(`[TitleOriginality] Some presearches failed: ${errors.join("; ")}`);
  }

  return {
    titles: [...titles],
    successfulSearches,
    sourcesChecked: [...sourcesChecked],
    queryCount: cleanQueries.length,
    errors,
  };
}

/**
 * Returns ok:false when an external catalog has an exact or near title match.
 * Network failures return ok:true with error set (fail-open) so production is not
 * halted offline — callers may choose fail-closed for new placers.
 */
export async function checkTitleOriginality(
  title: string,
  opts?: { failClosedOnNetworkError?: boolean; genre?: string | null },
): Promise<TitleOriginalityResult> {
  const cleaned = (title || "").trim();
  const checkedAt = new Date().toISOString();
  const normalized = normalizeTitleForOriginality(cleaned);

  if (!cleaned || cleaned.length < 3) {
    return { ok: false, title: cleaned, normalized, collisions: [], checkedAt, error: "Title too short" };
  }

  if (isClassicOrPublicDomainGenre(opts?.genre)) {
    return { ok: true, title: cleaned, normalized, collisions: [], checkedAt };
  }

  try {
    const results = await Promise.allSettled([
      searchOpenLibrary(cleaned),
      searchGoogleBooks(cleaned),
    ]);
    const collisions = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
    const sourcesChecked = results.flatMap((result, index) =>
      result.status === "fulfilled" ? [index === 0 ? "Open Library" : "Google Books"] : [],
    );
    const sourceErrors = results.flatMap((result, index) =>
      result.status === "rejected"
        ? [`${index === 0 ? "Open Library" : "Google Books"}: ${result.reason?.message || String(result.reason)}`]
        : [],
    );
    if (sourcesChecked.length === 0) {
      const error = sourceErrors.join("; ") || "All public catalog searches failed";
      return {
        ok: !opts?.failClosedOnNetworkError,
        title: cleaned,
        normalized,
        collisions: [],
        checkedAt,
        sourcesChecked,
        sourceErrors,
        error,
      };
    }
    // Prefer exact hits; near matches also block for AI-authored books
    const blocking = collisions.filter((c) => c.matchKind === "exact" || c.matchKind === "near");
    return {
      ok: blocking.length === 0,
      title: cleaned,
      normalized,
      collisions: blocking,
      checkedAt,
      sourcesChecked,
      sourceErrors,
      error: sourceErrors.length > 0 ? sourceErrors.join("; ") : undefined,
    };
  } catch (e: any) {
    const error = e?.message || String(e);
    if (opts?.failClosedOnNetworkError) {
      return { ok: false, title: cleaned, normalized, collisions: [], checkedAt, error };
    }
    console.warn(`[TitleOriginality] Network error (fail-open): ${error}`);
    return { ok: true, title: cleaned, normalized, collisions: [], checkedAt, error };
  }
}

/** Short human summary for logs / toasts. */
export function formatTitleCollisions(result: TitleOriginalityResult): string {
  const collisionSummary = result.collisions
    .slice(0, 5)
    .map(
      (c) =>
        `${c.matchKind.toUpperCase()} "${c.title}" (${c.authors.slice(0, 2).join(", ") || "unknown"}, ${c.source})`,
    )
    .join("; ");
  if (collisionSummary) {
    return result.error ? `${collisionSummary}; partial catalog outage: ${result.error}` : collisionSummary;
  }
  if (result.error && !result.ok) return `Could not verify against public catalogs: ${result.error}`;
  if (result.error) return `No match in reachable catalogs; incomplete check: ${result.error}`;
  return result.ok ? "No external title match found in the catalogs checked" : "Title could not be verified";
}
