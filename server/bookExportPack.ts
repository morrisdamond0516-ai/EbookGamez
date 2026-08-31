/**
 * Build a shareable library export: JSON metadata + cover image files (PNG/JPG).
 */
import fs from "fs";
import path from "path";
import archiver from "archiver";
import sharp from "sharp";
import type { Response } from "express";
import { db } from "./storage";
import { books, draftEbooks } from "@shared/schema";
import { coverFilenameFromUrl, localCoverPath } from "./coverStorage";
import { downloadBufferFromObjStore } from "./objectStorage";

export type ExportCoverRef = {
  coverUrl: string | null;
  coverFile: string | null;
  coverIncluded: boolean;
  coverMimeType: string | null;
};

export type BooksExportPayload = {
  exportedAt: string;
  sourceUrl: string;
  format: "zip-json-and-cover-images";
  readme: string;
  totalBooks: number;
  totalDrafts: number;
  uniqueCoverFiles: number;
  coversMissing: number;
  books: Array<Record<string, unknown> & ExportCoverRef>;
  drafts: Array<Record<string, unknown> & ExportCoverRef>;
};

const README = [
  "EbookGamez library export",
  "",
  "This ZIP contains:",
  "  1) ebookgamez-books-YYYY-MM-DD.json  — catalog + draft metadata",
  "  2) covers/                           — real PNG/JPG/WebP image files",
  "",
  "Each book/draft row in the JSON has coverFile, coverMimeType, coverIncluded.",
  "Upload the whole ZIP to Replit/Cursor, then unzip.",
].join("\n");

async function imageExtFromBuffer(buf: Buffer, coverUrl: string): Promise<string> {
  const fromName = path.extname(coverFilenameFromUrl(coverUrl) || coverUrl).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(fromName)) {
    return fromName === ".jpeg" ? ".jpg" : fromName;
  }
  try {
    const meta = await sharp(buf).metadata();
    if (meta.format === "jpeg") return ".jpg";
    if (meta.format === "webp") return ".webp";
    if (meta.format === "png") return ".png";
  } catch {
    /* fall through */
  }
  return ".png";
}

function mimeFromExt(ext: string): string {
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

/** Load cover bytes from local disk or object storage. */
export async function loadCoverBuffer(url: string | null | undefined): Promise<Buffer | null> {
  if (!url?.trim()) return null;

  const filename = coverFilenameFromUrl(url);
  if (filename) {
    const local = localCoverPath(filename);
    if (fs.existsSync(local) && fs.statSync(local).size > 0) {
      return fs.readFileSync(local);
    }
    const fromGcs = await downloadBufferFromObjStore(`/objstore/covers/${filename}`);
    if (fromGcs && fromGcs.length > 0) return fromGcs;
  }

  if (/^https?:\/\//i.test(url)) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {
      /* ignore */
    }
  }

  return null;
}

function pickCoverUrl(row: Record<string, unknown>): string | null {
  const coverUrl = row.coverUrl ?? row.cover_url;
  const backgroundUrl = row.backgroundUrl ?? row.background_url;
  return (typeof coverUrl === "string" && coverUrl) || (typeof backgroundUrl === "string" && backgroundUrl) || null;
}

/** JSON-safe row (Dates → ISO strings). */
function serializeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) out[k] = v.toISOString();
    else out[k] = v;
  }
  return out;
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

export async function buildBooksExportPayload(): Promise<{
  payload: BooksExportPayload;
  coverBuffers: Map<string, Buffer>;
}> {
  const [allBooks, allDrafts] = await Promise.all([
    db.select().from(books).orderBy(books.id),
    db
      .select({
        id: draftEbooks.id,
        title: draftEbooks.title,
        topic: draftEbooks.topic,
        genre: draftEbooks.genre,
        description: draftEbooks.description,
        status: draftEbooks.status,
        coverUrl: draftEbooks.coverUrl,
        backgroundUrl: draftEbooks.backgroundUrl,
        coverStyleId: draftEbooks.coverStyleId,
        publishedAt: draftEbooks.publishedAt,
        createdAt: draftEbooks.createdAt,
      })
      .from(draftEbooks)
      .orderBy(draftEbooks.id),
  ]);

  type RowRef = { row: Record<string, unknown>; prefix: "book" | "draft" };
  const refs: RowRef[] = [
    ...allBooks.map((b) => ({ row: b as Record<string, unknown>, prefix: "book" as const })),
    ...allDrafts.map((d) => ({ row: d as Record<string, unknown>, prefix: "draft" as const })),
  ];

  const coverBuffers = new Map<string, Buffer>();

  // Load each row's cover (parallel, capped) — one PNG/JPG per book/draft id
  await mapPool(refs, 12, async ({ row, prefix }) => {
    const id = Number(row.id);
    const coverUrl = pickCoverUrl(row);
    if (!coverUrl) return;

    const base = `covers/${prefix}-${id}`;
    if ([...coverBuffers.keys()].some((k) => k.startsWith(`${base}.`))) return;

    const loaded = await loadCoverBuffer(coverUrl);
    if (!loaded) return;

    const ext = await imageExtFromBuffer(loaded, coverUrl);
    coverBuffers.set(`${base}${ext}`, loaded);
  });

  function withCoverRefs(row: Record<string, unknown>, prefix: "book" | "draft"): Record<string, unknown> & ExportCoverRef {
    const id = Number(row.id);
    const coverUrl = pickCoverUrl(row);
    const base = `covers/${prefix}-${id}`;
    const storedKey = [...coverBuffers.keys()].find((k) => k.startsWith(`${base}.`));

    return {
      ...serializeRow(row),
      coverUrl,
      coverFile: storedKey ?? null,
      coverIncluded: !!storedKey,
      coverMimeType: storedKey ? mimeFromExt(path.extname(storedKey)) : null,
    };
  }

  const booksOut = allBooks.map((b) => withCoverRefs(b as Record<string, unknown>, "book"));
  const draftsOut = allDrafts.map((d) => withCoverRefs(d as Record<string, unknown>, "draft"));

  const payload: BooksExportPayload = {
    exportedAt: new Date().toISOString(),
    sourceUrl: process.env.REPLIT_DOMAINS?.split(",")[0] || "unknown",
    format: "zip-json-and-cover-images",
    readme: README,
    totalBooks: booksOut.length,
    totalDrafts: draftsOut.length,
    uniqueCoverFiles: coverBuffers.size,
    coversMissing: [...booksOut, ...draftsOut].filter((r) => r.coverUrl && !r.coverIncluded).length,
    books: booksOut,
    drafts: draftsOut,
  };

  return { payload, coverBuffers };
}

/** Stream ZIP — builds export first so errors return JSON, not a broken ZIP. */
export async function pipeBooksExportZip(res: Response): Promise<void> {
  const label = new Date().toISOString().slice(0, 10);
  const jsonName = `ebookgamez-books-${label}.json`;
  const zipName = `ebookgamez-books-${label}.zip`;

  console.log("[Download Books Pack] Building export…");
  const { payload, coverBuffers } = await buildBooksExportPayload();
  console.log(
    `[Download Books Pack] Ready: ${payload.totalBooks} books, ${payload.totalDrafts} drafts, ${coverBuffers.size} cover files`,
  );

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);
  if (typeof res.setTimeout === "function") {
    res.setTimeout(600_000);
  }

  const archive = archiver("zip", { zlib: { level: 5 } });
  archive.on("error", (err) => {
    console.error("[Download Books Pack] Archive error:", err);
    if (!res.headersSent) res.status(500).json({ error: err.message });
    else res.destroy();
  });

  archive.pipe(res);
  archive.append(JSON.stringify(payload, null, 2), { name: jsonName });

  for (const [name, buf] of coverBuffers) {
    archive.append(buf, { name });
  }

  archive.append(
    [
      payload.readme,
      "",
      `Generated: ${payload.exportedAt}`,
      `Books: ${payload.totalBooks}`,
      `Drafts: ${payload.totalDrafts}`,
      `Cover image files: ${coverBuffers.size}`,
      `Covers missing from storage: ${payload.coversMissing}`,
    ].join("\n"),
    { name: "README.txt" },
  );

  await archive.finalize();
}

export async function writeBooksExportZip(outputPath: string): Promise<BooksExportPayload> {
  const { payload, coverBuffers } = await buildBooksExportPayload();
  const label = new Date().toISOString().slice(0, 10);
  const jsonName = `ebookgamez-books-${label}.json`;

  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(outputPath);
    const archive = archiver("zip", { zlib: { level: 5 } });
    out.on("close", () => resolve());
    archive.on("error", reject);
    archive.pipe(out);
    archive.append(JSON.stringify(payload, null, 2), { name: jsonName });
    for (const [name, buf] of coverBuffers) {
      archive.append(buf, { name });
    }
    archive.append("See JSON coverFile paths for cover images.\n", { name: "README.txt" });
    archive.finalize();
  });

  return payload;
}
