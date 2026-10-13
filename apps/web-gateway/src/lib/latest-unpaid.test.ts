import { describe, expect, it } from "vitest";
import { latestUnpaidOnly } from "./utils";

const order = (id: string, o: Partial<Parameters<typeof latestUnpaidOnly>[0][number]>) => ({
  id, artworkId: "a1", buyerId: "b1", status: "cancelled", createdAt: "2026-10-01T00:00:00Z", paymentStatus: null as string | null, ...o,
});
const ids = (list: { id: string }[]) => list.map((o) => o.id);

describe("latestUnpaidOnly", () => {
  it("keeps one cancelled order per buyer, the newest, even across artworks", () => {
    const list = [
      order("old-a1", { createdAt: "2026-10-01T00:00:00Z" }),
      order("old-a2", { artworkId: "a2", createdAt: "2026-10-02T00:00:00Z" }),
      order("new-a3", { artworkId: "a3", createdAt: "2026-10-03T00:00:00Z" }),
      order("other-buyer", { buyerId: "b2", createdAt: "2026-10-01T00:00:00Z" }),
    ];
    expect(ids(latestUnpaidOnly(list))).toEqual(["new-a3", "other-buyer"]);
  });

  it("never drops paid or refunded orders, cancelled or not", () => {
    const list = [
      order("paid-cancelled", { paymentStatus: "success" }),
      order("refunded", { paymentStatus: "refunded", createdAt: "2026-10-02T00:00:00Z" }),
      order("unpaid-cancelled", { createdAt: "2026-10-03T00:00:00Z" }),
    ];
    expect(ids(latestUnpaidOnly(list))).toEqual(["paid-cancelled", "refunded", "unpaid-cancelled"]);
  });

  it("two cancelled orders created at the same instant leave one (the larger id)", () => {
    const list = [order("a", { artworkId: "a1" }), order("b", { artworkId: "a2" })];
    expect(ids(latestUnpaidOnly(list))).toEqual(["b"]);
  });

  it("a newer pending attempt for the same artwork hides the older cancelled one", () => {
    const list = [order("cancelled", {}), order("pending", { status: "pending", createdAt: "2026-10-02T00:00:00Z" })];
    expect(ids(latestUnpaidOnly(list))).toEqual(["pending"]);
  });
});
