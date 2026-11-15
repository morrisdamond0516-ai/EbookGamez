import { beforeEach, describe, expect, it, vi } from "vitest";

const { select, insert, update, limit } = vi.hoisted(() => ({
  select: vi.fn(), insert: vi.fn(), update: vi.fn(), limit: vi.fn(),
}));
vi.mock("./storage", () => ({ db: { select, insert, update } }));
vi.mock("./stripeClient", () => ({ getUncachableStripeClient: vi.fn() }));
import { checkoutBook } from "./subscriptionService";

describe("Unavailable subscription books", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    select.mockReturnValue({ from: () => ({ where: () => ({ limit }) }) });
  });
  it.each([
    { rows: [] },
    { rows: [{ id: 2, visible: false }] },
    { rows: [{ id: 3, visible: false }] },
  ])(
    "rejects a missing or hidden book before consuming credits or creating a checkout",
    async ({ rows }) => {
      limit.mockResolvedValue(rows);
      expect(await checkoutBook("reader@example.test", rows[0]?.id || 999))
        .toEqual({ success: false, error: expect.stringContaining("not currently available") });
      expect(select).toHaveBeenCalledOnce();
      expect(insert).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    },
  );
});
