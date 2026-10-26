import assert from "node:assert/strict";
import test from "node:test";
import { InternalServiceError } from "@atelier/config/service-client";
import { buildComplaintDetail } from "../src/infrastructure/complaint-detail.ts";

const reporterAuth = "00000000-0000-4000-8000-0000000000a1";
const buyerAuth = "00000000-0000-4000-8000-0000000000a2";
const sellerUser = "00000000-0000-4000-8000-0000000000b1";
const complaint = { id: "c1", orderId: "o1", reporterId: reporterAuth, reason: "Never arrived", status: "open", createdAt: "2026-10-20T10:00:00Z" };
const account = (id, authUserId, fullName, role) => ({ id, authUserId, fullName, email: `${fullName.toLowerCase().replace(/ /g, ".")}@example.org`, role, createdAt: "2026-09-01T00:00:00Z" });

/** Fake internal client answering the lookups buildComplaintDetail makes. */
function fake(overrides = {}) {
  const answers = {
    "commerce /v1/commerce/orders/o1": { id: "o1", buyerId: buyerAuth, artworkId: "w1", status: "paid", totalAmount: 931, currency: "USD", createdAt: "2026-10-18T10:00:00Z", shippingAddress: { fullName: "Buyer Name" } },
    "artist-artwork /v1/artist-artwork/artworks/w1": { id: "w1", title: "Autumn Landscape", imageUrl: "/a.jpg", artist: "Maria Wood", artistId: "ar1" },
    "artist-artwork /v1/artist-artwork/artists/ar1": { id: "ar1", displayName: "Maria Wood", userId: sellerUser },
    [`account /v1/account/users/by-auth-ids?ids=${reporterAuth},${buyerAuth}`]: { items: [account("u-rep", reporterAuth, "Reporter One", "buyer"), account("u-buy", buyerAuth, "Buyer Name", "buyer")] },
    [`account /v1/account/users/by-ids?ids=${sellerUser}`]: { items: [account(sellerUser, "00000000-0000-4000-8000-0000000000c1", "Maria Wood", "artist")] },
    ...overrides,
  };
  const seen = [];
  const request = async (service, path) => {
    seen.push(`${service} ${path}`);
    const answer = answers[`${service} ${path}`];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new InternalServiceError("missing", service, 404, "c");
    return answer;
  };
  return { request, seen };
}

test("an order complaint names the reporter, the buyer, the seller artist and the artwork, each with ids", async () => {
  const { request } = fake();
  const detail = await buildComplaintDetail(complaint, request);
  assert.equal(detail.reporter.fullName, "Reporter One");
  assert.equal(detail.reporter.id, "u-rep");
  assert.equal(detail.buyer.fullName, "Buyer Name");
  assert.equal(detail.order.id, "o1");
  assert.equal(detail.artwork.title, "Autumn Landscape");
  assert.equal(detail.artist.displayName, "Maria Wood");
  assert.equal(detail.artist.account.email, "maria.wood@example.org");
  assert.deepEqual(detail.unavailable, []);
});

test("when the reporter is also the buyer there is no second lookup", async () => {
  const { request, seen } = fake({
    "commerce /v1/commerce/orders/o1": { id: "o1", buyerId: reporterAuth, artworkId: "w1", status: "paid", totalAmount: 5, currency: "USD", createdAt: "x", shippingAddress: {} },
    [`account /v1/account/users/by-auth-ids?ids=${reporterAuth}`]: { items: [account("u-rep", reporterAuth, "Reporter One", "buyer")] },
  });
  const detail = await buildComplaintDetail(complaint, request);
  assert.equal(detail.buyer.id, "u-rep");
  assert.equal(seen.filter((s) => s.includes("by-auth-ids")).length, 1);
});

test("an artwork report (no order) still finds the artist", async () => {
  const { request } = fake({ [`account /v1/account/users/by-auth-ids?ids=${reporterAuth}`]: { items: [account("u-rep", reporterAuth, "Reporter One", "buyer")] } });
  const detail = await buildComplaintDetail({ ...complaint, orderId: undefined, artworkId: "w1" }, request);
  assert.equal(detail.order, null);
  assert.equal(detail.buyer, null);
  assert.equal(detail.artist.displayName, "Maria Wood");
});

test("a section that cannot be loaded is listed instead of failing the whole popup", async () => {
  const { request } = fake({
    "commerce /v1/commerce/orders/o1": new Error("down"),
    [`account /v1/account/users/by-auth-ids?ids=${reporterAuth}`]: { items: [account("u-rep", reporterAuth, "Reporter One", "buyer")] },
  });
  const detail = await buildComplaintDetail(complaint, request);
  assert.equal(detail.order, null);
  assert.ok(detail.unavailable.includes("order"));
  assert.equal(detail.reporter.fullName, "Reporter One");
});
