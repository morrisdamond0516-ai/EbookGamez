/**
 * Development-only cover reconciliation against the public live catalog.
 * Matches by title + author, copies immutable images into development storage,
 * backs up every replaced image, and never writes to live.
 */
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { and, eq, isNull, sql } from "drizzle-orm";
import { books, draftEbooks } from "@shared/schema";
import { db } from "./storage";
import {
  downloadBufferFromObjStore,
  getObjStoreBucketName,
  uploadToObjStore,
} from "./objectStorage";

const LIVE_BASE = (
  process.env.COVER_SYNC_BASE_URL ||
  process.env.SYNC_BASE_URL ||
  "https://ebookgamez.com"
).replace(/\/$/, "");
const IMAGE_SIZE_LIMIT = 25 * 1024 * 1024;

type MatchableBook = {
  title?: unknown;
  author?: unknown;
  coverUrl?: unknown;
  cover_url?: unknown;
};

type LocalBook = {
  title: string;
  author: string;
  coverUrl: string | null;
  sourceDraftId: number | null;
  draftTitle: string | null;
  draftStatus: string | null;
  draftCoverUrl: string | null;
};

/** book_change_log field holding the last live cover address already reconciled for a draft. */
const SEEN_FIELD = "live_cover_seen";

/**
 * Act only when live has a cover we have not reconciled yet. Otherwise a newer
 * cover made in development (or a restored one) would be reverted on every scan.
 */
export function isNewLiveCover(lastSeenUrl: string | undefined, liveUrl: string): boolean {
  return lastSeenUrl !== liveUrl;
}

async function loadSeenLiveCovers(): Promise<Map<number, string>> {
  const result: any = await db.execute(
    sql`SELECT DISTINCT ON (draft_id) draft_id, new_value FROM book_change_log
        WHERE field = ${SEEN_FIELD} ORDER BY draft_id, id DESC`,
  );
  return new Map((result.rows ?? result).map((row: any) => [Number(row.draft_id), String(row.new_value)]));
}

async function recordSeenLiveCover(draftId: number, liveUrl: string): Promise<void> {
  await db.execute(
    sql`INSERT INTO book_change_log (draft_id, field, old_value, new_value)
        VALUES (${draftId}, ${SEEN_FIELD}, NULL, ${liveUrl})`,
  );
}

type CoverPair = {
  development: LocalBook;
  live: MatchableBook;
};

type CoverRef = {
  url: string;
  filename: string;
};

function cleanKeyPart(value: unknown): string {
  return String(value ?? "").trim().toLocaleLowerCase();
}

function matchKey(book: MatchableBook): string | null {
  const title = cleanKeyPart(book.title);
  const author = cleanKeyPart(book.author);
  return title && author ? `${title}\u0000${author}` : null;
}

/** Matches only unique title-and-author pairs. Database IDs are never compared. */
export function matchBooksByTitleAndAuthor<T extends MatchableBook, U extends MatchableBook>(
  developmentBooks: T[],
  liveBooks: U[],
): Array<{ development: T; live: U }> {
  const localGroups = new Map<string, T[]>();
  const liveGroups = new Map<string, U[]>();
  for (const book of developmentBooks) {
    const key = matchKey(book);
    if (key) localGroups.set(key, [...(localGroups.get(key) ?? []), book]);
  }
  for (const book of liveBooks) {
    const key = matchKey(book);
    if (key) liveGroups.set(key, [...(liveGroups.get(key) ?? []), book]);
  }

  const pairs: Array<{ development: T; live: U }> = [];
  for (const [key, localRows] of localGroups) {
    const liveRows = liveGroups.get(key);
    if (localRows.length === 1 && liveRows?.length === 1) {
      pairs.push({ development: localRows[0], live: liveRows[0] });
    }
  }
  return pairs;
}

function coverUrl(book: MatchableBook): string {
  return String(book.coverUrl ?? book.cover_url ?? "").trim();
}

function sha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function safeFilename(filename: string): string {
  const basename = path.basename(filename);
  return basename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-180) || "cover.png";
}

function safeSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "book";
}

function getCoverRef(rawUrl: string, baseUrl: string, allowAnyOrigin = false): CoverRef | null {
  try {
    const parsed = new URL(rawUrl, baseUrl);
    const liveHostAllowlist = new Set([
      new URL(baseUrl).hostname.toLowerCase(),
      "ebookgamez.com",
      "www.ebookgamez.com",
      "ebookgamez.replit.app",
    ]);
    if (
      parsed.protocol !== "https:" ||
      (!allowAnyOrigin && !liveHostAllowlist.has(parsed.hostname.toLowerCase()))
    ) return null;
    const match = parsed.pathname.match(/^\/(?:objstore|uploads)\/covers\/(.+)$/);
    if (!match) return null;
    const filename = decodeURIComponent(match[1]);
    if (!filename || filename.split("/").some((part) => part === "..")) return null;
    const safe = filename.split("/").map(safeFilename).join("/");
    return {
      url: parsed.toString(),
      filename: safe,
    };
  } catch {
    return null;
  }
}

async function readDevelopmentCover(rawUrl: string): Promise<Buffer | null> {
  const ref = getCoverRef(rawUrl, "https://development.invalid", true);
  if (!ref) return null;
  if (rawUrl.startsWith("/objstore/") || rawUrl.includes("/objstore/covers/")) {
    return downloadBufferFromObjStore(`/objstore/covers/${ref.filename}`);
  }
  try {
    return await fs.readFile(path.join(process.cwd(), "uploads", "covers", ref.filename));
  } catch {
    return null;
  }
}

async function fetchLiveCover(rawUrl: string): Promise<{ buffer: Buffer; contentType: string; filename: string } | null> {
  const ref = getCoverRef(rawUrl, LIVE_BASE);
  if (!ref) return null;
  try {
    const response = await fetch(ref.url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return null;
    const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) return null;
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (declaredLength > IMAGE_SIZE_LIMIT) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > IMAGE_SIZE_LIMIT) return null;
    return { buffer, contentType, filename: ref.filename };
  } catch {
    return null;
  }
}

async function storeImmutableCover(
  buffer: Buffer,
  filename: string,
  contentType: string,
): Promise<string | null> {
  const hash = sha256(buffer);
  const ext = path.extname(filename) || ".png";
  const stem = path.basename(filename, ext);
  const variants = [
    filename,
    `${stem}-live-${hash.slice(0, 16)}${ext}`,
    ...[2, 3, 4].map((n) => `${stem}-live-${hash.slice(0, 16)}-${n}${ext}`),
  ];

  for (const candidate of variants) {
    const safe = safeFilename(candidate);
    const url = `/objstore/covers/${safe}`;
    const existing = await downloadBufferFromObjStore(url);
    if (existing) {
      if (sha256(existing) === hash) return url;
      continue;
    }

    const uploaded = await uploadToObjStore(buffer, `public/covers/${safe}`, contentType);
    if (!uploaded) continue;
    const verify = await downloadBufferFromObjStore(url);
    if (verify && sha256(verify) === hash) return url;
  }
  return null;
}

async function saveRecoveryCopy(
  buffer: Buffer,
  title: string,
  originalUrl: string,
): Promise<string | null> {
  const hash = sha256(buffer);
  const ext = path.extname(originalUrl.split("?")[0]) || ".png";
  const date = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `recovery-${safeSlug(title)}-${date}-${hash.slice(0, 16)}${ext}`;
  const recoveryUrl = `/objstore/covers/${filename}`;
  const extension = ext.toLowerCase();
  const contentType =
    extension === ".jpg" || extension === ".jpeg"
      ? "image/jpeg"
      : extension === ".webp"
        ? "image/webp"
        : extension === ".gif"
          ? "image/gif"
          : "image/png";
  const uploaded = await uploadToObjStore(buffer, `public/covers/${filename}`, contentType);
  if (!uploaded) return null;
  const verify = await downloadBufferFromObjStore(recoveryUrl);
  return verify && sha256(verify) === hash ? recoveryUrl : null;
}

async function fetchLiveCatalog(): Promise<MatchableBook[]> {
  const response = await fetch(`${LIVE_BASE}/api/books`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`Live catalog returned HTTP ${response.status}`);
  const body: any = await response.json();
  const rows = Array.isArray(body) ? body : Array.isArray(body?.books) ? body.books : null;
  if (!rows) throw new Error("Live catalog response did not contain a book list");
  return rows;
}

async function loadDevelopmentBooks(): Promise<LocalBook[]> {
  return db
    .select({
      title: books.title,
      author: books.author,
      coverUrl: books.coverUrl,
      sourceDraftId: books.sourceDraftId,
      visible: books.visible,
      draftTitle: draftEbooks.title,
      draftStatus: draftEbooks.status,
      draftCoverUrl: draftEbooks.coverUrl,
    })
    .from(books)
    .leftJoin(draftEbooks, eq(books.sourceDraftId, draftEbooks.id))
    .then((rows) =>
      rows
        .filter((row) => row.visible !== false)
        .map((row) => ({
          title: row.title,
          author: row.author,
          coverUrl: row.coverUrl,
          sourceDraftId: row.sourceDraftId,
          draftTitle: row.draftTitle ?? null,
          draftStatus: row.draftStatus ?? null,
          draftCoverUrl: row.draftCoverUrl ?? null,
        })),
    );
}

async function updateDevelopmentCover(
  pair: CoverPair,
  newUrl: string,
  recoveryUrls: Array<{ oldUrl: string; recoveryUrl: string }>,
): Promise<boolean> {
  const local = pair.development;
  const sourceDraftId = local.sourceDraftId;
  if (!sourceDraftId) {
    console.warn(`[LiveCoverSync] Skipped "${local.title}": no linked development draft to update safely.`);
    return false;
  }

  return db.transaction(async (tx) => {
    const matchingBooks = await tx
      .select({
        sourceDraftId: books.sourceDraftId,
        coverUrl: books.coverUrl,
      })
      .from(books)
      .where(and(eq(books.title, local.title), eq(books.author, local.author)));
    if (
      matchingBooks.length !== 1 ||
      matchingBooks[0].sourceDraftId !== local.sourceDraftId ||
      matchingBooks[0].coverUrl !== local.coverUrl
    ) {
      console.warn(`[LiveCoverSync] Skipped "${local.title}": development title/author match is ambiguous or changed.`);
      return false;
    }

    const drafts = await tx
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        status: draftEbooks.status,
        coverUrl: draftEbooks.coverUrl,
      })
      .from(draftEbooks)
      .where(eq(draftEbooks.id, sourceDraftId))
      .limit(1);
    const draft = drafts[0];
    if (
      !draft ||
      draft.title !== local.title ||
      draft.status !== "published" ||
      draft.coverUrl !== local.draftCoverUrl
    ) {
      console.warn(`[LiveCoverSync] Skipped "${local.title}": linked draft is not the exact published title.`);
      return false;
    }

    const oldCatalogUrl = matchingBooks[0].coverUrl;
    const oldDraftUrl = draft.coverUrl;
    const changedDraft = await tx
      .update(draftEbooks)
      .set({ coverUrl: newUrl })
      .where(
        and(
          eq(draftEbooks.id, draft.id),
          eq(draftEbooks.title, local.title),
          eq(draftEbooks.status, "published"),
          oldDraftUrl === null ? isNull(draftEbooks.coverUrl) : eq(draftEbooks.coverUrl, oldDraftUrl),
        ),
      )
      .returning({ id: draftEbooks.id });
    if (changedDraft.length !== 1) return false;

    // The DB trigger normally syncs the catalog row. This compare-and-set also
    // covers environments where the trigger has not yet been installed.
    await tx
      .update(books)
      .set({ coverUrl: newUrl })
      .where(
        and(
          eq(books.title, local.title),
          eq(books.author, local.author),
          oldCatalogUrl === null ? isNull(books.coverUrl) : eq(books.coverUrl, oldCatalogUrl),
          eq(books.sourceDraftId, sourceDraftId),
        ),
      );

    for (const backup of recoveryUrls) {
      await tx.execute(
        sql`INSERT INTO book_change_log (draft_id, field, old_value, new_value)
            VALUES (${draft.id}, 'live_cover_recovery_copy', ${backup.oldUrl}, ${backup.recoveryUrl})`,
      );
    }

    const updatedBook = await tx
      .select({ coverUrl: books.coverUrl })
      .from(books)
      .where(and(eq(books.title, local.title), eq(books.author, local.author)))
      .limit(1);
    if (updatedBook[0]?.coverUrl !== newUrl) {
      throw new Error(`Catalog cover did not update for "${local.title}"`);
    }
    return true;
  });
}

async function syncOnePair(pair: CoverPair): Promise<"updated" | "same" | "skipped"> {
  const devUrls = [pair.development.coverUrl, pair.development.draftCoverUrl]
    .map((url) => String(url ?? "").trim())
    .filter((url, index, all) => url && all.indexOf(url) === index);
  const liveUrl = coverUrl(pair.live);
  if (!liveUrl || !devUrls.length || pair.development.draftStatus !== "published" || pair.development.draftTitle !== pair.development.title) {
    return "skipped";
  }

  const live = await fetchLiveCover(liveUrl);
  if (!live) {
    console.warn(`[LiveCoverSync] Skipped "${pair.development.title}": live cover could not be verified.`);
    return "skipped";
  }
  const liveHash = sha256(live.buffer);

  const oldImages: Array<{ url: string; buffer: Buffer }> = [];
  for (const url of devUrls) {
    const buffer = await readDevelopmentCover(url);
    if (!buffer) {
      console.warn(`[LiveCoverSync] Skipped "${pair.development.title}": could not read old cover for recovery.`);
      return "skipped";
    }
    oldImages.push({ url, buffer });
  }

  if (oldImages.every(({ buffer }) => sha256(buffer) === liveHash)) return "same";

  const recoveryUrls: Array<{ oldUrl: string; recoveryUrl: string }> = [];
  const backedUpHashes = new Set<string>();
  for (const old of oldImages) {
    const oldHash = sha256(old.buffer);
    if (backedUpHashes.has(oldHash)) continue;
    const recoveryUrl = await saveRecoveryCopy(old.buffer, pair.development.title, old.url);
    if (!recoveryUrl) {
      console.warn(`[LiveCoverSync] Skipped "${pair.development.title}": old cover backup failed.`);
      return "skipped";
    }
    backedUpHashes.add(oldHash);
    recoveryUrls.push({ oldUrl: old.url, recoveryUrl });
  }

  const newUrl = await storeImmutableCover(live.buffer, live.filename, live.contentType);
  if (!newUrl) {
    console.warn(`[LiveCoverSync] Skipped "${pair.development.title}": verified development copy could not be stored.`);
    return "skipped";
  }

  const updated = await updateDevelopmentCover(pair, newUrl, recoveryUrls);
  if (!updated) return "skipped";
  console.log(
    `[LiveCoverSync] Updated development cover for "${pair.development.title}" (${recoveryUrls.length} recovery image(s) saved).`,
  );
  return "updated";
}

let scanRunning = false;

export async function runLiveCoverAutoSync(): Promise<{ matched: number; updated: number; unchanged: number; skipped: number }> {
  if (process.env.NODE_ENV !== "development" || !process.env.REPL_ID) {
    return { matched: 0, updated: 0, unchanged: 0, skipped: 0 };
  }
  if (!getObjStoreBucketName()) {
    console.warn("[LiveCoverSync] Object Storage is unavailable; no cover changes were made.");
    return { matched: 0, updated: 0, unchanged: 0, skipped: 0 };
  }
  if (scanRunning) return { matched: 0, updated: 0, unchanged: 0, skipped: 0 };
  scanRunning = true;
  try {
    const [developmentBooks, liveBooks] = await Promise.all([
      loadDevelopmentBooks(),
      fetchLiveCatalog(),
    ]);
    const pairs = matchBooksByTitleAndAuthor(developmentBooks, liveBooks) as CoverPair[];
    let updated = 0;
    let unchanged = 0;
    let skipped = 0;
    const seen = await loadSeenLiveCovers();
    for (const pair of pairs) {
      const draftId = pair.development.sourceDraftId;
      const liveUrl = coverUrl(pair.live);
      if (draftId && liveUrl && !isNewLiveCover(seen.get(draftId), liveUrl)) {
        unchanged++;
        continue;
      }
      let result: "updated" | "same" | "skipped";
      try {
        result = await syncOnePair(pair);
        if (draftId && result !== "skipped") await recordSeenLiveCover(draftId, liveUrl);
      } catch (error: any) {
        console.warn(`[LiveCoverSync] Skipped "${pair.development.title}": ${error?.message || error}`);
        result = "skipped";
      }
      if (result === "updated") updated++;
      else if (result === "same") unchanged++;
      else skipped++;
    }
    console.log(
      `[LiveCoverSync] Scan finished: ${pairs.length} exact title/author match(es), ${updated} updated, ${unchanged} already current, ${skipped} skipped.`,
    );
    return { matched: pairs.length, updated, unchanged, skipped };
  } catch (error: any) {
    console.error("[LiveCoverSync] Scan failed:", error?.message || error);
    return { matched: 0, updated: 0, unchanged: 0, skipped: 0 };
  } finally {
    scanRunning = false;
  }
}

export function startLiveCoverAutoSync(): void {
  if (process.env.NODE_ENV !== "development" || !process.env.REPL_ID) {
    console.log("[LiveCoverSync] Automatic live-cover checks are disabled outside Replit development.");
    return;
  }
  if (process.env.AUTO_SYNC_LIVE_COVERS?.toLowerCase() === "false") {
    console.log("[LiveCoverSync] Automatic live-cover checks are disabled by configuration.");
    return;
  }
  console.log("[LiveCoverSync] Checking live covers once after startup; live data is read-only.");
  const firstCheck = setTimeout(() => void runLiveCoverAutoSync(), 20_000);
  firstCheck.unref?.();
}
