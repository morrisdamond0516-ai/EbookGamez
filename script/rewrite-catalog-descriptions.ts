/**
 * Explicit, restartable maintenance command. Never runs on app startup/deploy.
 * Default: generate/review only. --apply updates description fields ONLY.
 * Production writes use the existing authenticated application API, not SQL.
 *
 * npx tsx script/rewrite-catalog-descriptions.ts --target=development --apply
 * npx tsx script/rewrite-catalog-descriptions.ts --target=production --url=https://verified-domain --apply
 * Add --cache-only to prohibit ALL AI generation and transfer only saved copy.
 */
import pg from "pg";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { generateCatalogCopy, manuscriptHash } from "../server/catalogCopyGenerator";
import { cleanCatalogDescription, validateCatalogDescription } from "../shared/catalogDescription";

type Entry = { id: number; title: string; genre: string; category?: string; description?: string | null; sourceDraftId?: number | null; [key: string]: unknown };
type Draft = { id: number; title: string; genre: string; content: string | null; description: string | null; outline?: string | null };
type Result = { id: number; title: string; sourceHash?: string; description?: string; status: string; reason?: string };
const args = new Set(process.argv.slice(2));
const option = (key: string) => [...args].find(a => a.startsWith(`--${key}=`))?.slice(key.length + 3);
const target = option("target") || "development";
if (!["development", "production"].includes(target)) throw new Error("Invalid target");
const apply = args.has("--apply");
const cacheOnly = args.has("--cache-only");
const base = option("url");
if (target === "production" && (!base || !base.startsWith("https://"))) throw new Error("Pass the verified production URL explicitly");
const dir = "generated-artifacts/catalog-descriptions";
const pool = target === "development" ? new pg.Pool({ connectionString: process.env.DATABASE_URL }) : null;
let token: string | undefined;
const results: Result[] = [];

async function api(path: string, body?: unknown, method?: string) {
  const response = await fetch(`${base}${path}`, {
    method: method || (body === undefined ? "GET" : "POST"),
    headers: { "Content-Type": "application/json", ...(token ? { "x-admin-token": token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`Application request ${path} returned HTTP ${response.status}`);
  return response.json();
}
const normalize = (title: string) => title.trim().toLowerCase();
const fingerprint = (book: Entry) => JSON.stringify(Object.fromEntries(
  Object.entries(book).filter(([key]) => key !== "description").sort(([a], [b]) => a.localeCompare(b)),
));

async function saveReport() {
  const suffix = option("ids") ? "-selected" : "";
  await writeFile(`${dir}/${target}${suffix}-report.json`, JSON.stringify({ target, apply, updatedAt: new Date().toISOString(), total: results.length, results }, null, 2));
}

async function processBook(book: Entry, draft?: Draft) {
  try {
    // Published catalog books may legitimately still have a ready/draft source.
    // Read that exact source with admin auth; do not change its publication state.
    if (!draft && !pool && book.sourceDraftId) {
      const linked = await api(`/api/content-studio/drafts/${book.sourceDraftId}`) as Draft;
      if (normalize(linked.title) === normalize(book.title)) draft = linked;
    }
    if (!draft?.content || normalize(draft.title) !== normalize(book.title)) {
      throw new Error(draft ? "Linked manuscript title does not match the catalog title" : "No matching source manuscript found");
    }
    const sourceHash = manuscriptHash(draft.content);
    // Content + title key allows safe reuse across environments with different IDs.
    const cacheKey = manuscriptHash(`${book.title}\n${sourceHash}`);
    const file = `${dir}/${cacheKey}.json`;
    let copy: Awaited<ReturnType<typeof generateCatalogCopy>>;
    try {
      const cached = JSON.parse(await readFile(file, "utf8"));
      cached.description = cleanCatalogDescription(cached.description);
      if (cached.title !== book.title || cached.contentHash !== sourceHash ||
        validateCatalogDescription(cached.description).length) throw new Error("Invalid cached description");
      copy = { description: cached.description, draftDescription: "", contentHash: sourceHash };
      // Reattach copy to this environment's notes, never another draft's metadata.
      const { withCatalogCopy } = await import("../shared/catalogDescription");
      copy.draftDescription = withCatalogCopy(draft.description, { title: book.title, contentHash: sourceHash, description: copy.description });
    } catch (error: any) {
      if (error.code !== "ENOENT") throw error;
      if (cacheOnly) throw new Error("No matching saved description; skipped without making an AI request");
      copy = await generateCatalogCopy({ ...draft, title: book.title, category: book.category });
      await writeFile(file, JSON.stringify({ title: book.title, contentHash: sourceHash, description: copy.description }, null, 2));
    }
    if (apply && pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const locked = await client.query("SELECT * FROM books WHERE id=$1 FOR UPDATE", [book.id]);
        const currentDraft = await client.query("SELECT * FROM draft_ebooks WHERE id=$1 FOR UPDATE", [draft.id]);
        if (!locked.rows[0] || !currentDraft.rows[0] ||
          normalize(locked.rows[0].title) !== normalize(book.title) ||
          currentDraft.rows[0].content !== draft.content ||
          currentDraft.rows[0].description !== draft.description ||
          normalize(currentDraft.rows[0].title) !== normalize(book.title)) throw new Error("Source changed during generation");
        const beforeBook = JSON.stringify({ ...locked.rows[0], description: null });
        const beforeDraft = JSON.stringify({ ...currentDraft.rows[0], description: null });
        const updatedBook = await client.query("UPDATE books SET description=$1 WHERE id=$2 RETURNING *", [copy.description, book.id]);
        const updatedDraft = await client.query("UPDATE draft_ebooks SET description=$1 WHERE id=$2 RETURNING *", [copy.draftDescription, draft.id]);
        if (JSON.stringify({ ...updatedBook.rows[0], description: null }) !== beforeBook ||
          JSON.stringify({ ...updatedDraft.rows[0], description: null }) !== beforeDraft) throw new Error("Non-description fields changed");
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
    } else if (apply) {
      const before = await api(`/api/books/${book.id}`) as Entry;
      if (before.title !== book.title || before.sourceDraftId !== book.sourceDraftId) throw new Error("Live identity changed");
      const after = await api(`/api/books/${book.id}`, { description: copy.description }, "PUT") as Entry;
      if (fingerprint(before) !== fingerprint(after) || after.description !== copy.description) throw new Error("Unexpected live update result");
      const verified = await api(`/api/books/${book.id}`) as Entry;
      if (verified.description !== copy.description) throw new Error("Live description did not persist");
    }
    results.push({ id: book.id, title: book.title, sourceHash, description: copy.description, status: apply ? "updated" : "generated" });
    console.log(`[${target}] ${results.length}: ${apply ? "Updated" : "Prepared"} book ${book.id} "${book.title}"`);
  } catch (error: any) {
    // Never output provider response bodies, auth tokens, or manuscript content.
    const reason = String(error.message || "Unknown error").replace(/sk-[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 300);
    results.push({ id: book.id, title: book.title, status: "blocked", reason });
    console.log(`[${target}] BLOCKED book ${book.id}: ${reason}`);
  }
  await saveReport();
}

async function main() {
  await mkdir(dir, { recursive: true });
  let books: Entry[];
  if (pool) {
    const catalog = await pool.query('SELECT id,title,genre,category,description,source_draft_id AS "sourceDraftId" FROM books ORDER BY id');
    books = catalog.rows;
  } else {
    const login = await api("/api/admin/login", { password: process.env.ADMIN_PASSWORD });
    token = login.token;
    if (!token) throw new Error("Admin authentication failed");
    const catalog = await api("/api/books");
    books = Array.isArray(catalog) ? catalog : catalog.books;
    if (!Array.isArray(books)) throw new Error("Unexpected catalog response");
  }
  const limit = Number(option("limit") || books.length);
  if (option("ids")) {
    const ids = new Set(option("ids")!.split(",").map(Number));
    books = books.filter(book => ids.has(book.id));
  }
  books = books.slice(0, limit);
  console.log(`[${target}] Processing ${books.length} books; apply=${apply}`);
  for (let offset = 0; offset < books.length; offset += 12) {
    const batch = books.slice(offset, offset + 12);
    let drafts: Draft[];
    if (pool) {
      const rows = await pool.query(
        "SELECT id,title,genre,content,description,outline FROM draft_ebooks WHERE id=ANY($1::int[]) OR lower(trim(title))=ANY($2::text[])",
        [batch.map(b => b.sourceDraftId).filter(Boolean), batch.map(b => normalize(b.title))],
      );
      drafts = rows.rows;
    } else {
      const response = await api("/api/admin/export-drafts-for-pull", { mode: "titles", titles: batch.map(b => b.title), limit: 20 });
      drafts = response.drafts;
      if (!Array.isArray(drafts)) throw new Error("Unexpected manuscript export response");
    }
    // Bound provider concurrency. Every book is independently checkpointed.
    for (let start = 0; start < batch.length; start += 4) {
      await Promise.all(batch.slice(start, start + 4).map(book => {
        const exact = drafts.filter(d => normalize(d.title) === normalize(book.title));
        const draft = exact.find(d => d.id === book.sourceDraftId) || (exact.length === 1 ? exact[0] : undefined);
        return processBook(book, draft);
      }));
    }
  }
  const blocked = results.filter(r => r.status === "blocked");
  await saveReport();
  console.log(JSON.stringify({ target, total: results.length, completed: results.length - blocked.length, blocked: blocked.length, report: `${dir}/${target}${option("ids") ? "-selected" : ""}-report.json` }));
  if (blocked.length) process.exitCode = 2;
}

main().catch(error => {
  console.error(`Catalog batch stopped: ${error.message}`);
  process.exitCode = 1;
}).finally(async () => {
  if (token) { try { await api("/api/admin/logout", {}); } catch { /* session stays server-side only */ } }
  await pool?.end();
});
