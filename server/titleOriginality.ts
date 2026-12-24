/**
 * External title originality checks across public book catalogs and stores.
 * Classic / public-domain catalog titles are exempt when genre starts with "Classic".
 * AI-authored EbookGamez titles must not exactly (or nearly) match an existing published book.
 */
export type ExternalTitleSource =
  | "openlibrary"
  | "googlebooks"
  | "amazon"
  | "barnesandnoble"
  | "goodreads"
  | "applebooks"
  | "internetarchive"
  | "libraryofcongress";

export type ExternalTitleHit = {
  source: ExternalTitleSource;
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

type CatalogRecord = {
  title: string;
  authors: string[];
  year?: number | null;
};

type CatalogMode = "title" | "topic";

type CatalogSource = {
  id: ExternalTitleSource;
  label: string;
  search: (query: string, limit: number, mode: CatalogMode) => Promise<CatalogRecord[]>;
};

const CATALOG_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json,text/plain,*/*",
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

const OWN_CATALOG_AUTHOR_RE = /\bdamond\s+morris\b|\bmorris,\s*damond\b|\bebookgamez\b/i;

/** Our own published listings are not outside collisions. */
export function isOwnCatalogAuthor(authors: string[] | null | undefined, extraText?: string | null): boolean {
  const blob = [...(authors || []), extraText || ""].join(" ");
  return OWN_CATALOG_AUTHOR_RE.test(blob);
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
  // A short published title such as "Wait" or "The Temple" must not block a longer original title.
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length >= 16 && wordSet(shorter).size >= 3 && longer.includes(shorter)) return "near";
  if (hasSharedSignaturePhrase(a, b)) return "near";
  const aw = wordSet(a);
  const bw = [...wordSet(b)];
  if (aw.size < 3) return null;
  const hit = bw.filter((w) => aw.has(w)).length;
  if (hit >= Math.min(aw.size, 4) && hit / aw.size >= 0.8) return "near";
  return null;
}

function textField(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = textField(item);
      if (text) return text;
    }
    return "";
  }
  if (value && typeof value === "object" && "title" in value) {
    return textField((value as { title?: unknown }).title);
  }
  return "";
}

function authorList(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap((item) => authorList(item)).slice(0, 4);
  if (typeof value === "object" && value && "name" in value) {
    const name = textField((value as { name?: unknown }).name);
    return name ? [name] : [];
  }
  return [];
}

function yearFrom(value: unknown): number | null {
  const text = textField(value);
  const year = text ? parseInt(text.slice(0, 4), 10) : NaN;
  return Number.isFinite(year) ? year : null;
}

async function fetchCatalog(
  url: string,
  label: string,
  extraHeaders?: Record<string, string>,
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { ...CATALOG_HEADERS, ...extraHeaders },
        signal: AbortSignal.timeout(15000),
      });
      if (response.ok) return response;
      lastError = new Error(`${label} returned HTTP ${response.status}`);
      if (response.status !== 429 && response.status < 500) throw lastError;
    } catch (error: any) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt === 3) throw lastError;
    }
    const delayMs = process.env.VITEST ? 0 : 400 * attempt * attempt;
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw lastError || new Error(`${label} search failed`);
}

async function searchOpenLibrary(
  query: string,
  limit: number,
  mode: CatalogMode,
): Promise<CatalogRecord[]> {
  const param = mode === "title" ? "title" : "q";
  const url =
    `https://openlibrary.org/search.json?${param}=` +
    encodeURIComponent(query) +
    `&limit=${limit}&fields=title,author_name,first_publish_year`;
  const r = await fetchCatalog(url, "Open Library");
  const j = (await r.json()) as {
    docs?: Array<{ title?: string; author_name?: string[]; first_publish_year?: number }>;
  };
  return (j.docs || [])
    .map((doc) => ({
      title: doc.title || "",
      authors: doc.author_name || [],
      year: doc.first_publish_year ?? null,
    }))
    .filter((record) => record.title);
}

async function searchGoogleBooks(
  query: string,
  limit: number,
  mode: CatalogMode,
): Promise<CatalogRecord[]> {
  const q = mode === "title" ? `intitle:${query}` : query;
  const url =
    "https://www.googleapis.com/books/v1/volumes?q=" +
    encodeURIComponent(q) +
    `&maxResults=${Math.min(limit, 40)}`;
  const r = await fetchCatalog(url, "Google Books");
  const j = (await r.json()) as {
    items?: Array<{
      volumeInfo?: { title?: string; authors?: string[]; publishedDate?: string };
    }>;
  };
  return (j.items || [])
    .map((item) => {
      const info = item.volumeInfo || {};
      return {
        title: info.title || "",
        authors: info.authors || [],
        year: yearFrom(info.publishedDate),
      };
    })
    .filter((record) => record.title);
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

export function parseAmazonSearchResults(html: string, limit: number): CatalogRecord[] {
  const records: CatalogRecord[] = [];
  const seen = new Set<string>();
  const blocks = (html || "").split('data-component-type="s-search-result"').slice(1);
  for (const block of blocks) {
    const heading = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const title = decodeHtmlEntities((heading?.[1] || "").replace(/<[^>]+>/g, " "));
    if (!title || /^(results|more results|skip to|keyboard shortcuts)$/i.test(title)) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const authorMatch =
      block.match(/class="a-size-base(?:-plus)? a-link-normal[^"]*"[^>]*>([^<]+)</i) ||
      block.match(/by\s*<\/span>\s*<a[^>]*>([^<]+)</i);
    const author = decodeHtmlEntities(authorMatch?.[1] || "");
    const usableAuthor = /^(kindle|kindle edition|audiobook|audible|paperback|hardcover)$/i.test(author)
      ? ""
      : author;
    records.push({ title, authors: usableAuthor ? [usableAuthor] : [] });
    if (records.length >= limit) break;
  }
  return records;
}

async function searchAmazonAutocomplete(query: string, limit: number): Promise<CatalogRecord[]> {
  const url =
    "https://completion.amazon.com/api/2017/suggestions?mid=ATVPDKIKX0DER&alias=stripbooks&prefix=" +
    encodeURIComponent(query) +
    `&limit=${Math.min(limit, 11)}`;
  const r = await fetchCatalog(url, "Amazon");
  const j = (await r.json()) as { suggestions?: Array<{ value?: string }> };
  return (j.suggestions || [])
    .map((item) => ({ title: item.value || "", authors: [] as string[] }))
    .filter((record) => record.title);
}

async function searchAmazon(query: string, limit: number): Promise<CatalogRecord[]> {
  try {
    const url =
      "https://www.amazon.com/s?k=" +
      encodeURIComponent(query) +
      "&i=stripbooks";
    const response = await fetchCatalog(url, "Amazon", {
      Accept: "text/html,application/xhtml+xml",
    });
    const html = await response.text();
    if (/captcha|robot check|enter the characters you see/i.test(html)) {
      throw new Error("Amazon search was blocked");
    }
    const results = parseAmazonSearchResults(html, Math.min(limit, 24));
    if (results.length > 0) return results;
  } catch {
    // Fall back to Amazon book suggestions if the full search page is unavailable.
  }
  return searchAmazonAutocomplete(query, limit);
}

async function searchBarnesAndNoble(query: string, limit: number): Promise<CatalogRecord[]> {
  const url =
    "https://www.barnesandnoble.com/api/custom-retail-search-query?query=" +
    encodeURIComponent(query) +
    `&pageSize=${Math.min(limit, 24)}`;
  const r = await fetchCatalog(url, "Barnes & Noble", {
    Referer: "https://www.barnesandnoble.com/",
  });
  const j = (await r.json()) as Array<{
    title?: string;
    productType?: string;
    metafields?: Array<{ namespace?: string; key?: string; value?: string }>;
  }>;
  if (!Array.isArray(j)) return [];
  return j
    .map((item) => {
      const contributor = item.metafields?.find(
        (field) => field.namespace === "bnb" && field.key === "keyContributor",
      )?.value;
      let authors: string[] = [];
      if (contributor) {
        try {
          const parsed = JSON.parse(contributor) as Array<{ fullName?: string }>;
          authors = parsed.map((person) => person.fullName || "").filter(Boolean);
        } catch {
          authors = [];
        }
      }
      return { title: item.title || "", authors };
    })
    .filter((record) => record.title);
}

async function searchGoodreads(query: string): Promise<CatalogRecord[]> {
  const url =
    "https://www.goodreads.com/book/auto_complete?format=json&q=" + encodeURIComponent(query);
  const r = await fetchCatalog(url, "Goodreads");
  const j = (await r.json()) as Array<{
    bookTitleBare?: string;
    title?: string;
    author?: { name?: string };
  }>;
  if (!Array.isArray(j)) return [];
  return j
    .map((item) => ({
      title: item.bookTitleBare || item.title || "",
      authors: item.author?.name ? [item.author.name] : [],
    }))
    .filter((record) => record.title);
}

async function searchAppleBooks(query: string, limit: number): Promise<CatalogRecord[]> {
  const url =
    "https://itunes.apple.com/search?term=" +
    encodeURIComponent(query) +
    `&entity=ebook&limit=${Math.min(limit, 20)}`;
  const r = await fetchCatalog(url, "Apple Books");
  const j = (await r.json()) as {
    results?: Array<{ trackName?: string; artistName?: string; releaseDate?: string }>;
  };
  return (j.results || [])
    .map((item) => ({
      title: item.trackName || "",
      authors: item.artistName ? [item.artistName] : [],
      year: yearFrom(item.releaseDate),
    }))
    .filter((record) => record.title);
}

async function searchInternetArchive(query: string, limit: number, mode: CatalogMode): Promise<CatalogRecord[]> {
  const q =
    mode === "title"
      ? `title:"${query.replace(/"/g, "")}" AND mediatype:texts`
      : `(${query.replace(/"/g, "")}) AND mediatype:texts`;
  const url =
    "https://archive.org/advancedsearch.php?q=" +
    encodeURIComponent(q) +
    `&fl[]=title&fl[]=creator&fl[]=year&rows=${Math.min(limit, 20)}&page=1&output=json`;
  const r = await fetchCatalog(url, "Internet Archive");
  const j = (await r.json()) as {
    response?: { docs?: Array<{ title?: unknown; creator?: unknown; year?: unknown }> };
  };
  return (j.response?.docs || [])
    .map((doc) => ({
      title: textField(doc.title),
      authors: authorList(doc.creator),
      year: yearFrom(doc.year),
    }))
    .filter((record) => record.title);
}

async function searchLibraryOfCongress(query: string, limit: number): Promise<CatalogRecord[]> {
  const url =
    "https://www.loc.gov/books/?q=" +
    encodeURIComponent(query) +
    `&fo=json&c=${Math.min(limit, 20)}&at=results`;
  const r = await fetchCatalog(url, "Library of Congress");
  const j = (await r.json()) as {
    results?: Array<{ title?: unknown; contributor?: unknown; date?: unknown }>;
  };
  return (j.results || [])
    .map((row) => ({
      title: textField(row.title),
      authors: authorList(row.contributor),
      year: yearFrom(row.date),
    }))
    .filter((record) => record.title);
}

export const TITLE_CATALOGS: CatalogSource[] = [
  { id: "openlibrary", label: "Open Library", search: searchOpenLibrary },
  { id: "googlebooks", label: "Google Books", search: searchGoogleBooks },
  { id: "amazon", label: "Amazon", search: (query, limit) => searchAmazon(query, limit) },
  { id: "barnesandnoble", label: "Barnes & Noble", search: (query, limit) => searchBarnesAndNoble(query, limit) },
  { id: "goodreads", label: "Goodreads", search: (query) => searchGoodreads(query) },
  { id: "applebooks", label: "Apple Books", search: searchAppleBooks },
  { id: "internetarchive", label: "Internet Archive", search: searchInternetArchive },
  { id: "libraryofcongress", label: "Library of Congress", search: (query, limit) => searchLibraryOfCongress(query, limit) },
];

export const TITLE_CATALOG_COUNT = TITLE_CATALOGS.length;

export function catalogSourceLabel(source: string | null | undefined): string {
  return TITLE_CATALOGS.find((catalog) => catalog.id === source)?.label || source || "catalog";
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

  const requests = cleanQueries.flatMap((query) =>
    TITLE_CATALOGS.map((catalog) => ({ catalog, query })),
  );
  const results = await Promise.allSettled(
    requests.map(async ({ catalog, query }) => catalog.search(query, limitPerSource, "topic")),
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
      sourcesChecked.add(request.catalog.label);
      for (const record of result.value) {
        const cleaned = record.title.trim();
        if (cleaned) titles.add(cleaned);
      }
    } else {
      errors.push(`${request.catalog.label}: ${result.reason?.message || String(result.reason)}`);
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
    const results = await Promise.allSettled(
      TITLE_CATALOGS.map((catalog) => catalog.search(cleaned, 40, "title")),
    );
    const collisions: ExternalTitleHit[] = [];
    const sourcesChecked: string[] = [];
    const sourceErrors: string[] = [];
    const ownMatchTitles = new Set<string>();

    for (let index = 0; index < results.length; index++) {
      const result = results[index];
      const catalog = TITLE_CATALOGS[index];
      if (result.status === "rejected") {
        sourceErrors.push(`${catalog.label}: ${result.reason?.message || String(result.reason)}`);
        continue;
      }
      sourcesChecked.push(catalog.label);
      for (const record of result.value) {
        const kind = classifyTitleMatch(cleaned, record.title);
        if (!kind) continue;
        if (isOwnCatalogAuthor(record.authors, record.title)) {
          ownMatchTitles.add(normalizeTitleForOriginality(record.title));
          continue;
        }
        collisions.push({
          source: catalog.id,
          title: record.title,
          authors: record.authors,
          year: record.year ?? null,
          matchKind: kind,
        });
      }
    }

    if (ownMatchTitles.size > 0) {
      for (let index = collisions.length - 1; index >= 0; index--) {
        const hit = collisions[index];
        if ((hit.authors || []).length === 0 && ownMatchTitles.has(normalizeTitleForOriginality(hit.title))) {
          collisions.splice(index, 1);
        }
      }
    }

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
        `${c.matchKind.toUpperCase()} "${c.title}" (${c.authors.slice(0, 2).join(", ") || "unknown"}, ${catalogSourceLabel(c.source)})`,
    )
    .join("; ");
  if (collisionSummary) {
    return result.error ? `${collisionSummary}; partial catalog outage: ${result.error}` : collisionSummary;
  }
  if (result.error && !result.ok) return `Could not verify against public catalogs: ${result.error}`;
  if (result.error) return `No match in reachable catalogs; incomplete check: ${result.error}`;
  return result.ok ? "No external title match found in the catalogs checked" : "Title could not be verified";
}
