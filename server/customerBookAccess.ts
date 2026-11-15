import type { RequestHandler } from "express";

type CatalogBook = { id: number; visible?: boolean | null };
type PurchaseOrder = { id: number; status: string };
type PurchaseItem = { bookId: number | null; purchaseType?: string | null };

export interface PurchaseAccess {
  purchased: boolean;
  download: boolean;
  online: boolean;
}

// Visibility controls NEW sales, not rights already bought by a customer.
export async function getCompletedPurchaseAccess(
  orders: PurchaseOrder[],
  bookId: number,
  getItems: (orderId: number) => Promise<PurchaseItem[]>,
): Promise<PurchaseAccess> {
  const access = { purchased: false, download: false, online: false };
  for (const order of orders) {
    if (order.status !== "completed") continue;
    const items = await getItems(order.id);
    for (const item of items) {
      if (item.bookId !== bookId) continue;
      const type = item.purchaseType || "download";
      access.purchased = true;
      access.download ||= type === "download" || type === "bundle";
      access.online ||= type === "read_online" || type === "bundle";
    }
  }
  return access;
}

export async function canViewCatalogBook(
  book: CatalogBook,
  isAdmin: boolean,
  email: string | null,
  getOrders: (email: string) => Promise<PurchaseOrder[]>,
  getItems: (orderId: number) => Promise<PurchaseItem[]>,
): Promise<boolean> {
  if (book.visible !== false || isAdmin) return true;
  if (!email) return false;
  return (await getCompletedPurchaseAccess(await getOrders(email), book.id, getItems)).purchased;
}

// Runs before discounts, free-order shortcuts, or Stripe session creation.
// Reject the WHOLE cart rather than silently charging for a smaller selection.
export function createCheckoutAvailabilityGuard(
  getBook: (id: number) => Promise<CatalogBook | undefined>,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const items = req.body?.items;
      if (!Array.isArray(items) || !items.length) {
        res.status(400).json({ error: "Cart items are required" });
        return;
      }
      const rawIds = items.map(item => item?.id ?? item?.bookId);
      if (rawIds.some(id =>
        typeof id !== "number" && (typeof id !== "string" || !/^\d+$/.test(id)),
      )) {
        res.status(400).json({ error: "Cart contains an invalid book ID" });
        return;
      }
      const ids = rawIds.map(Number);
      if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
        res.status(400).json({ error: "Cart contains an invalid book ID" });
        return;
      }
      const books = await Promise.all(ids.map(getBook));
      const unavailableBookIds = ids.filter((_, index) => !books[index] || books[index]?.visible === false);
      if (unavailableBookIds.length) {
        res.status(409).json({
          error: "One or more books are no longer available. Remove them from your cart before checking out.",
          code: "books_unavailable",
          unavailableBookIds: [...new Set(unavailableBookIds)],
        });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
