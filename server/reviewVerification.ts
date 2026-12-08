import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "./storage";
import { activeCheckouts, bookReviews, orderItems, orders, readingAccess, subscriptions } from "@shared/schema";

export interface VerifiedReviewStats {
  reviewCount: number;
  averageRating: number | null;
}

/**
 * Check whether an authenticated customer email has verified purchase or
 * Reading Pass checkout/access history for a specific book.
 */
export async function hasVerifiedBookAccess(email: string | null | undefined, bookId: number): Promise<boolean> {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const [paidOrder] = await db
    .select({ id: orders.id })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(
      and(
        sql`LOWER(${orders.customerEmail}) = ${normalized}`,
        eq(orders.status, "completed"),
        eq(orderItems.bookId, bookId),
      ),
    )
    .limit(1);

  if (paidOrder) return true;

  const [accessRow] = await db
    .select({ id: readingAccess.id })
    .from(readingAccess)
    .where(
      and(
        eq(readingAccess.bookId, bookId),
        sql`LOWER(${readingAccess.customerEmail}) = ${normalized}`,
      ),
    )
    .limit(1);

  if (accessRow) return true;

  const [subCheckout] = await db
    .select({ id: activeCheckouts.id })
    .from(activeCheckouts)
    .innerJoin(subscriptions, sql`LOWER(${subscriptions.customerEmail}) = LOWER(${activeCheckouts.customerEmail})`)
    .where(
      and(
        eq(activeCheckouts.bookId, bookId),
        sql`LOWER(${activeCheckouts.customerEmail}) = ${normalized}`,
        inArray(subscriptions.status, ["active", "trialing"]),
      ),
    )
    .limit(1);

  return Boolean(subCheckout);
}

/**
 * Fetch verified-purchase review counts and average ratings for a batch of book IDs.
 * Unverified/legacy reviews are excluded from public counts and averages.
 */
export async function getVerifiedReviewStatsByBookIds(
  bookIds: number[],
): Promise<Map<number, VerifiedReviewStats>> {
  const stats = new Map<number, VerifiedReviewStats>();
  const uniqueIds = Array.from(new Set(bookIds.filter((id) => Number.isFinite(id))));
  if (uniqueIds.length === 0) return stats;

  const rows = await db
    .select({
      bookId: bookReviews.bookId,
      count: sql<number>`count(*)`,
      avg: sql<number>`avg(${bookReviews.rating})`,
    })
    .from(bookReviews)
    .where(
      and(
        inArray(bookReviews.bookId, uniqueIds),
        eq(bookReviews.verifiedPurchase, true),
      ),
    )
    .groupBy(bookReviews.bookId);

  for (const row of rows) {
    const count = Number(row.count ?? 0);
    const avg = count > 0 && row.avg != null ? Math.round(Number(row.avg) * 10) / 10 : null;
    stats.set(row.bookId, { reviewCount: count, averageRating: avg });
  }

  return stats;
}

export async function attachVerifiedReviewStats<T extends { id: number }>(
  bookList: T[],
): Promise<Array<T & VerifiedReviewStats>> {
  const stats = await getVerifiedReviewStatsByBookIds(bookList.map((b) => b.id));
  return bookList.map((book) => {
    const stat = stats.get(book.id);
    return {
      ...book,
      reviewCount: stat?.reviewCount ?? 0,
      averageRating: stat?.averageRating ?? null,
    };
  });
}
