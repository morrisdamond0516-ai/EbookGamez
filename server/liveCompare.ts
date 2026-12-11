/**
 * Read-only "Cursor vs live" comparison. NEVER writes to live — only GET requests.
 *
 * Cursor and live are separate databases with no automatic link, so they can silently drift apart
 * (e.g. 810 drafts on one side, 780 on the other). This reports exactly how they differ so it is visible in the app.
 * Compares: draft counts by status, drafts present on only one side, same title with different status,
 * storefront books present on only one side, and storefront cover files that differ.
 * Text differences per book are tracked by the push stamps (see shared/prodSyncMetadata.ts / verify-prod-sync-against-live.ts).
 */
import { db } from "./storage";
import { books, draftEbooks } from "@shared/schema";

const key = (t: unknown) => String(t ?? "").toLowerCase().trim();
const coverFile = (u: unknown) => String(u ?? "").split("?")[0].split("/").pop() || "";
const cap = <T,>(a: T[], n = 60) => ({ total: a.length, items: a.slice(0, n) });

export type LiveCompareResult =
  | { applicable: false; reason: string }
  | { applicable: true; error: string }
  | {
      applicable: true;
      checkedAt: string;
      liveUrl: string;
      inSync: boolean;
      counts: {
        drafts: { cursor: number; live: number };
        published: { cursor: number; live: number };
        storefront: { cursor: number; live: number };
        cursorByStatus: Record<string, number>;
        liveByStatus: Record<string, number>;
      };
      onlyInCursorDrafts: ReturnType<typeof cap<{ id: number; title: string; status: string }>>;
      onlyOnLiveDrafts: ReturnType<typeof cap<{ id: number; title: string; status: string }>>;
      statusDiffers: ReturnType<typeof cap<{ title: string; cursor: string; live: string }>>;
      storefrontOnlyInCursor: ReturnType<typeof cap<string>>;
      storefrontOnlyOnLive: ReturnType<typeof cap<string>>;
      coverDiffers: ReturnType<typeof cap<{ title: string; cursor: string; live: string }>>;
    };

let cache: { at: number; value: LiveCompareResult } | null = null;

export async function compareWithLive(force = false): Promise<LiveCompareResult> {
  if (process.env.NODE_ENV === "production" || process.env.REPL_ID) {
    return { applicable: false, reason: "This check runs from Cursor (local) and compares against the live site." };
  }
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.value;
  const live = (process.env.LIVE_BASE_URL || "https://EbookGamez.replit.app").replace(/\/$/, "");
  try {
    if (!process.env.ADMIN_PASSWORD) return { applicable: true, error: "ADMIN_PASSWORD is not set, cannot read the live site." };
    const lr = await fetch(`${live}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!lr.ok) return { applicable: true, error: `Live login failed (${lr.status}).` };
    const { token } = (await lr.json()) as { token: string };

    const [dr, br] = await Promise.all([
      fetch(`${live}/api/content-studio/drafts?status=all&limit=3000`, { headers: { "x-admin-token": token }, signal: AbortSignal.timeout(120_000) }).then((r) => r.json()) as Promise<any>,
      fetch(`${live}/api/books?limit=5000`, { signal: AbortSignal.timeout(120_000) }).then((r) => r.json()) as Promise<any>,
    ]);
    const liveDrafts: any[] = Array.isArray(dr) ? dr : dr.drafts ?? [];
    const liveBooks: any[] = Array.isArray(br) ? br : br.books ?? [];

    const cursorDrafts = await db.select({ id: draftEbooks.id, title: draftEbooks.title, status: draftEbooks.status }).from(draftEbooks);
    const cursorBooks = (await db.select({ title: books.title, coverUrl: books.coverUrl, visible: books.visible }).from(books)).filter((b) => b.visible !== false);

    const tally = (rows: { status: string }[]) => rows.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
    const liveByTitle = new Map<string, any>(liveDrafts.map((d) => [key(d.title), d]));
    const cursorByTitle = new Map<string, any>(cursorDrafts.map((d) => [key(d.title), d]));

    const onlyInCursor = cursorDrafts.filter((d) => !liveByTitle.has(key(d.title)));
    const onlyOnLive = liveDrafts.filter((d) => !cursorByTitle.has(key(d.title))).map((d) => ({ id: d.id, title: d.title, status: d.status }));
    const statusDiffers = cursorDrafts
      .filter((d) => liveByTitle.has(key(d.title)) && liveByTitle.get(key(d.title)).status !== d.status)
      .map((d) => ({ title: d.title, cursor: d.status, live: liveByTitle.get(key(d.title)).status as string }));

    const liveBookByTitle = new Map<string, any>(liveBooks.map((b) => [key(b.title), b]));
    const cursorBookByTitle = new Map<string, any>(cursorBooks.map((b) => [key(b.title), b]));
    const storefrontOnlyCursor = cursorBooks.filter((b) => !liveBookByTitle.has(key(b.title))).map((b) => b.title);
    const storefrontOnlyLive = liveBooks.filter((b) => !cursorBookByTitle.has(key(b.title))).map((b) => String(b.title));
    const coverDiffers = cursorBooks
      .filter((b) => liveBookByTitle.has(key(b.title)) && coverFile(liveBookByTitle.get(key(b.title)).coverUrl) !== coverFile(b.coverUrl))
      .map((b) => ({ title: b.title, cursor: coverFile(b.coverUrl), live: coverFile(liveBookByTitle.get(key(b.title)).coverUrl) }));

    const value: LiveCompareResult = {
      applicable: true,
      checkedAt: new Date().toISOString(),
      liveUrl: live,
      inSync:
        cursorDrafts.length === liveDrafts.length && onlyInCursor.length === 0 && onlyOnLive.length === 0 && statusDiffers.length === 0 &&
        storefrontOnlyCursor.length === 0 && storefrontOnlyLive.length === 0 && coverDiffers.length === 0,
      counts: {
        drafts: { cursor: cursorDrafts.length, live: liveDrafts.length },
        published: { cursor: cursorDrafts.filter((d) => d.status === "published").length, live: liveDrafts.filter((d) => d.status === "published").length },
        storefront: { cursor: cursorBooks.length, live: liveBooks.length },
        cursorByStatus: tally(cursorDrafts),
        liveByStatus: tally(liveDrafts),
      },
      onlyInCursorDrafts: cap(onlyInCursor),
      onlyOnLiveDrafts: cap(onlyOnLive),
      statusDiffers: cap(statusDiffers),
      storefrontOnlyInCursor: cap(storefrontOnlyCursor),
      storefrontOnlyOnLive: cap(storefrontOnlyLive),
      coverDiffers: cap(coverDiffers),
    };
    cache = { at: Date.now(), value };
    return value;
  } catch (e: any) {
    return { applicable: true, error: `Could not reach the live site: ${e?.message || e}` };
  }
}
