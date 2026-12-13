import { describe, expect, it } from "vitest";
import { ArtistVerifiedPayloadSchema, ArtworkReleasedPayloadSchema, ArtworkVerifiedPayloadSchema, DomainEventTypeSchema, OrderCompletedPayloadSchema, OrderCreatedPayloadSchema, ReturnRequestedPayloadSchema, OrderShippedPayloadSchema, PaymentFailedPayloadSchema, PaymentSucceededPayloadSchema } from "./events.ts";

const uuid1 = "00000000-0000-4000-8000-000000000001";
const uuid2 = "00000000-0000-4000-8000-000000000002";

describe("DomainEventTypeSchema", () => {
  it("accepts ArtistVerified (Phase 5, G-22)", () => {
    expect(DomainEventTypeSchema.safeParse("ArtistVerified").success).toBe(true);
  });

  it("rejects an unknown event type", () => {
    expect(DomainEventTypeSchema.safeParse("SomethingElse").success).toBe(false);
  });
});

describe("ArtworkVerifiedPayloadSchema", () => {
  it("accepts a payload without reviewerId (backward compatible)", () => {
    expect(ArtworkVerifiedPayloadSchema.safeParse({ artworkId: uuid1, status: "verified" }).success).toBe(true);
  });

  it("accepts a payload with reviewerId", () => {
    expect(ArtworkVerifiedPayloadSchema.safeParse({ artworkId: uuid1, status: "rejected", reviewerId: uuid2 }).success).toBe(true);
  });

  it("rejects a missing artworkId or invalid status", () => {
    expect(ArtworkVerifiedPayloadSchema.safeParse({ status: "verified" }).success).toBe(false);
    expect(ArtworkVerifiedPayloadSchema.safeParse({ artworkId: uuid1, status: "pending" }).success).toBe(false);
  });
});

describe("ArtistVerifiedPayloadSchema", () => {
  it("accepts a valid payload", () => {
    expect(ArtistVerifiedPayloadSchema.safeParse({ artistId: uuid1, status: "verified", reviewerId: uuid2 }).success).toBe(true);
  });

  it("rejects a missing artistId or invalid status", () => {
    expect(ArtistVerifiedPayloadSchema.safeParse({ status: "verified" }).success).toBe(false);
    expect(ArtistVerifiedPayloadSchema.safeParse({ artistId: uuid1, status: "pending" }).success).toBe(false);
  });
});

describe("OrderCreatedPayloadSchema", () => {
  it("accepts a valid payload", () => {
    expect(OrderCreatedPayloadSchema.safeParse({ orderId: uuid1, buyerId: uuid2, artworkId: uuid1, amount: 100, currency: "USD" }).success).toBe(true);
  });

  it("rejects a missing field", () => {
    expect(OrderCreatedPayloadSchema.safeParse({ orderId: uuid1, buyerId: uuid2, amount: 100, currency: "USD" }).success).toBe(false);
  });
});

describe("PaymentSucceededPayloadSchema", () => {
  it("accepts a valid payload", () => {
    expect(PaymentSucceededPayloadSchema.safeParse({ paymentId: uuid1, orderId: uuid2, buyerId: uuid1, artworkId: uuid2, amount: 100, currency: "USD" }).success).toBe(true);
  });

  it("rejects a missing field", () => {
    expect(PaymentSucceededPayloadSchema.safeParse({ paymentId: uuid1, orderId: uuid2, amount: 100, currency: "USD" }).success).toBe(false);
  });
});

describe("PaymentFailedPayloadSchema", () => {
  it("accepts a valid payload", () => {
    expect(PaymentFailedPayloadSchema.safeParse({ paymentId: uuid1, orderId: uuid2, buyerId: uuid1, artworkId: uuid2, amount: 100, currency: "USD" }).success).toBe(true);
  });

  it("rejects a missing field", () => {
    expect(PaymentFailedPayloadSchema.safeParse({ paymentId: uuid1, orderId: uuid2, amount: 100, currency: "USD" }).success).toBe(false);
  });
});

describe("OrderShippedPayloadSchema", () => {
  it("accepts a valid payload", () => {
    expect(OrderShippedPayloadSchema.safeParse({ orderId: uuid1, shipmentId: uuid2, carrier: "GHN", trackingNumber: "GHN123" }).success).toBe(true);
  });

  it("rejects a missing field", () => {
    expect(OrderShippedPayloadSchema.safeParse({ orderId: uuid1, carrier: "GHN", trackingNumber: "GHN123" }).success).toBe(false);
  });
});

describe("OrderCompleted and ReturnRequested", () => {
  it("are domain event types", () => {
    expect(DomainEventTypeSchema.safeParse("OrderCompleted").success).toBe(true);
    expect(DomainEventTypeSchema.safeParse("ReturnRequested").success).toBe(true);
  });
  it("OrderCompleted says who completed it: the buyer or the system", () => {
    expect(OrderCompletedPayloadSchema.safeParse({ orderId: uuid1, completedBy: "system" }).success).toBe(true);
    expect(OrderCompletedPayloadSchema.safeParse({ orderId: uuid1, completedBy: "buyer" }).success).toBe(true);
    expect(OrderCompletedPayloadSchema.safeParse({ orderId: uuid1, completedBy: "admin" }).success).toBe(false);
  });
  it("ReturnRequested needs the order, the buyer and the reason", () => {
    expect(ReturnRequestedPayloadSchema.safeParse({ orderId: uuid1, buyerId: uuid2, reason: "cracked" }).success).toBe(true);
    expect(ReturnRequestedPayloadSchema.safeParse({ orderId: uuid1, buyerId: uuid2 }).success).toBe(false);
  });
});

describe("ArtworkReleased", () => {
  it("is a known event type whose payload names the artwork and the ended reservation", () => {
    expect(DomainEventTypeSchema.safeParse("ArtworkReleased").success).toBe(true);
    expect(ArtworkReleasedPayloadSchema.safeParse({ artworkId: uuid1, reservationId: uuid2 }).success).toBe(true);
    expect(ArtworkReleasedPayloadSchema.safeParse({ artworkId: uuid1 }).success).toBe(false);
  });
});
