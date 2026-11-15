import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { canViewCatalogBook, createCheckoutAvailabilityGuard, getCompletedPurchaseAccess } from "./customerBookAccess";

describe("Checkout availability gate", () => {
  function setup() {
    const getBook = vi.fn(async (id: number) =>
      id === 2 ? { id, visible: false } : id === 725 ? { id, visible: true } : undefined);
    const charge = vi.fn((_req, res) => res.json({ accepted: true }));
    const app = express();
    app.use(express.json());
    app.post("/api/checkout", createCheckoutAvailabilityGuard(getBook), charge);
    return { app, charge, getBook };
  }
  it.each(["download", "read_online", "bundle"])("rejects a hidden %s edition before payment", async purchaseType => {
    const { app, charge } = setup();
    const result = await request(app).post("/api/checkout").send({ items: [{ id: 2, purchaseType }] });
    expect(result.status).toBe(409);
    expect(result.body.unavailableBookIds).toEqual([2]);
    expect(charge).not.toHaveBeenCalled();
  });
  it("rejects an entire mixed saved cart, including discount shortcuts", async () => {
    const { app, charge } = setup();
    const result = await request(app).post("/api/checkout").send({
      items: [{ bookId: 725 }, { bookId: 2 }], promoCode: "GOOGLETEST",
    });
    expect(result.status).toBe(409);
    expect(charge).not.toHaveBeenCalled();
  });
  it("does not silently omit a deleted book", async () => {
    const { app, charge } = setup();
    expect((await request(app).post("/api/checkout").send({ items: [{ id: 725 }, { id: 999 }] })).status).toBe(409);
    expect(charge).not.toHaveBeenCalled();
  });
  it("passes available books through to the normal checkout", async () => {
    const { app, charge } = setup();
    expect((await request(app).post("/api/checkout").send({ items: [{ id: "725" }] })).status).toBe(200);
    expect(charge).toHaveBeenCalledOnce();
  });
  it.each([
    {}, { items: [] }, { items: [null] }, { items: [{ id: "2bad" }] },
    { items: [{ id: -2 }] }, { items: [{ id: "2e2" }] }, { items: [{ id: true }] },
  ])(
    "rejects malformed carts without creating an order", async body => {
      const { app, charge } = setup();
      expect((await request(app).post("/api/checkout").send(body)).status).toBe(400);
      expect(charge).not.toHaveBeenCalled();
    },
  );
});

describe("Completed purchase rights", () => {
  const completed = [{ id: 1, status: "completed" }];
  it.each([
    ["download", true, false],
    ["read_online", false, true],
    ["bundle", true, true],
    [null, true, false],
    ["invalid", false, false],
  ])("uses the correct rights for %s purchases", async (purchaseType, download, online) => {
    expect(await getCompletedPurchaseAccess(completed, 42, async () => [
      { bookId: 42, purchaseType: purchaseType as string | null },
    ])).toEqual({ purchased: true, download, online });
  });
  it("never grants access from unpaid, pending, failed, or refunded orders", async () => {
    const getItems = vi.fn(async () => [{ bookId: 42, purchaseType: "bundle" }]);
    const orders = ["pending", "failed", "refunded", "unpaid"].map((status, id) => ({ id, status }));
    expect(await getCompletedPurchaseAccess(orders, 42, getItems))
      .toEqual({ purchased: false, download: false, online: false });
    expect(getItems).not.toHaveBeenCalled();
  });
  it("combines separate purchases rather than taking only the first matching item", async () => {
    expect(await getCompletedPurchaseAccess(completed, 42, async () => [
      { bookId: 42, purchaseType: "read_online" },
      { bookId: 42, purchaseType: "download" },
    ])).toEqual({ purchased: true, download: true, online: true });
  });
  it("does not grant access to another book", async () => {
    expect((await getCompletedPurchaseAccess(completed, 42, async () => [
      { bookId: 43, purchaseType: "bundle" },
    ])).purchased).toBe(false);
  });
  it("hides direct links from guests and non-buyers, but preserves admin and purchaser access", async () => {
    const book = { id: 42, visible: false };
    const getOrders = vi.fn(async () => completed);
    const getItems = vi.fn(async () => [{ bookId: 42, purchaseType: "download" }]);
    expect(await canViewCatalogBook(book, false, null, getOrders, getItems)).toBe(false);
    expect(getOrders).not.toHaveBeenCalled();
    expect(await canViewCatalogBook(book, true, null, getOrders, getItems)).toBe(true);
    expect(await canViewCatalogBook(book, false, "buyer@example.test", getOrders, getItems)).toBe(true);
    expect(await canViewCatalogBook(book, false, "other@example.test", async () => [], getItems)).toBe(false);
  });
  it("does not require authentication for an available book", async () => {
    const lookup = vi.fn();
    expect(await canViewCatalogBook({ id: 42, visible: true }, false, null, lookup, lookup)).toBe(true);
    expect(lookup).not.toHaveBeenCalled();
  });
});
