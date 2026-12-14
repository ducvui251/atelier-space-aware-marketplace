import { z } from "zod";
import { CorrelationIdSchema } from "./transport.ts";

export const DomainEventTypeSchema = z.enum([
  "ArtworkPublished",
  "ArtworkResubmitted",
  "ArtworkVerified",
  "ArtworkAiStatusChanged",
  "ArtistVerified",
  "ArtistProfileUpdated",
  "ArtworkReserved",
  "ArtworkReleased",
  "ArtworkSold",
  "ArtworkSaved",
  "ArtistFollowed",
  "OrderCreated",
  "PaymentSucceeded",
  "PaymentFailed",
  "OrderShipped",
  "OrderCompleted",
  "ReturnRequested",
  "ComplaintOpened",
]);

export const DomainEventSchema = z.object({
  id: z.string().uuid(),
  type: DomainEventTypeSchema,
  version: z.literal("v1"),
  occurredAt: z.string().datetime(),
  correlationId: CorrelationIdSchema,
  producer: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export type DomainEvent = z.infer<typeof DomainEventSchema>;

// --- Implemented event payloads --------------------------------------------
// Artist & Artwork is the producer for all three; Catalog & Discovery is the
// only consumer implemented so far (MICROSERVICE_100_PLAN.md Phase 4 — one
// complete, tested path rather than every event in the catalog table).

export const ArtworkPublishedPayloadSchema = z.object({
  artworkId: z.string().uuid(),
  artistId: z.string().uuid(),
  // Added for Admin's notification feed (G-notif) — the title/artist name
  // let a "new submission" notification render without Admin calling back
  // into Artist & Artwork for display copy. Optional so the schema still
  // accepts an older producer/payload that only ever sent the two ids.
  title: z.string().optional(),
  artistName: z.string().optional(),
});

// Fired by updatePersistedArtwork (catalog-repository.ts) whenever an
// artist edits an already-reviewed artwork — that PATCH unconditionally
// resets verification_status back to 'pending', pulling a live listing
// back into the review queue with nothing surfacing that to Admin before
// this event existed. Same shape as ArtworkPublished (Admin's consumer
// renders both as "needs review", just with different copy).
export const ArtworkResubmittedPayloadSchema = z.object({
  artworkId: z.string().uuid(),
  artistId: z.string().uuid(),
  title: z.string(),
  artistName: z.string(),
  // How many fields actually changed (buildArtworkChanges in
  // catalog-repository.ts) — lets the notification say "3 changes" instead
  // of just "resubmitted", without Admin re-fetching the artwork to know.
  changedFieldsCount: z.number().int().min(0).optional(),
});

export const ArtworkVerifiedPayloadSchema = z.object({
  artworkId: z.string().uuid(),
  status: z.enum(["verified", "rejected"]),
  reviewerId: z.string().uuid().optional(),
  note: z.string().trim().optional(),
});

// Verification's own outbox event (Phase 5, G-22) — Artist & Artwork
// consumes this to update its projection instead of being PATCHed
// synchronously. It deliberately does NOT re-publish under this same type
// afterward (that caused a self-consumption loop — see catalog-repository.ts
// and server.ts's `emitEvent` option); Catalog gets the update by directly
// consuming this same event on the shared routing key instead.
export const ArtistVerifiedPayloadSchema = z.object({
  artistId: z.string().uuid(),
  status: z.enum(["verified", "rejected"]),
  reviewerId: z.string().uuid().optional(),
  note: z.string().trim().optional(),
});

export const ArtistProfileUpdatedPayloadSchema = z.object({
  artistId: z.string().uuid(),
  userId: z.string().uuid(),
  displayName: z.string().trim().min(1),
  imageUrl: z.string().trim().min(1).optional(),
  profileVersion: z.string().datetime(),
});

export type ArtistProfileUpdatedPayload = z.infer<typeof ArtistProfileUpdatedPayloadSchema>;

// Fired by artist-artwork-service whenever a work's AI label can have changed (created, edited,
// disputed, reviewed). Catalog drops/restores the shop listing; Room Preview re-syncs AI exhibitions.
export const ArtworkAiStatusChangedPayloadSchema = z.object({
  artworkId: z.string().uuid(),
  artistId: z.string().uuid(),
  aiLabelled: z.boolean(),
  aiDetectionStatus: z.enum(["none", "clean", "detected", "prompt_mismatch", "disputed", "confirmed_ai", "cleared"]),
});

export const ArtworkSoldPayloadSchema = z.object({
  artworkId: z.string().uuid(),
});

// A reservation ended without a sale (buyer cancelled, checkout expired): the artwork is available again, so read models must refresh it.
export const ArtworkReleasedPayloadSchema = z.object({
  artworkId: z.string().uuid(),
  reservationId: z.string().uuid(),
});

export const ArtworkReservedPayloadSchema = z.object({
  artworkId: z.string().uuid(),
  reservationId: z.string().uuid(),
  expiresAt: z.string(),
});

// Commerce's outbox events (Phase 5) — Admin consumes both to populate
// admin.order_feed. Each payload carries enough fields (buyerId, artworkId,
// amount, currency) to upsert a complete row on its own, so the read model
// self-heals correctly regardless of which of the two events a consumer
// processes first (see admin-repository.ts).
export const OrderCreatedPayloadSchema = z.object({
  orderId: z.string().uuid(),
  buyerId: z.string().uuid(),
  artworkId: z.string().uuid(),
  amount: z.number(),
  currency: z.string(),
});

export const PaymentSucceededPayloadSchema = z.object({
  paymentId: z.string().uuid(),
  orderId: z.string().uuid(),
  buyerId: z.string().uuid(),
  artworkId: z.string().uuid(),
  amount: z.number(),
  currency: z.string(),
});

// Also Commerce (from shipOrder) -> Admin (marks admin.order_feed shipped).
export const OrderShippedPayloadSchema = z.object({
  orderId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  carrier: z.string(),
  trackingNumber: z.string(),
});

// Commerce (buyer pressed "Mark as received", or the 48 h sweep) -> Admin (marks admin.order_feed completed).
export const OrderCompletedPayloadSchema = z.object({
  orderId: z.string().uuid(),
  completedBy: z.enum(["buyer", "system"]),
});

// Commerce (buyer asked to return an order) -> Admin (opens a complaint of kind "return" for an admin to decide).
export const ReturnRequestedPayloadSchema = z.object({
  orderId: z.string().uuid(),
  buyerId: z.string().uuid(),
  reason: z.string(),
});

// Phase 6 (G-04) — driven by Stripe's payment_intent.payment_failed webhook,
// the only genuine trigger for this event (there is no "payment failed"
// signal in the poll-confirm path, which only distinguishes not-yet-paid
// from paid).
export const PaymentFailedPayloadSchema = z.object({
  paymentId: z.string().uuid(),
  orderId: z.string().uuid(),
  buyerId: z.string().uuid(),
  artworkId: z.string().uuid(),
  amount: z.number(),
  currency: z.string(),
});

export type ArtworkPublishedPayload = z.infer<typeof ArtworkPublishedPayloadSchema>;
export type ArtworkResubmittedPayload = z.infer<typeof ArtworkResubmittedPayloadSchema>;
export type ArtworkVerifiedPayload = z.infer<typeof ArtworkVerifiedPayloadSchema>;
export type ArtistVerifiedPayload = z.infer<typeof ArtistVerifiedPayloadSchema>;
export type ArtworkSoldPayload = z.infer<typeof ArtworkSoldPayloadSchema>;
export type ArtworkReservedPayload = z.infer<typeof ArtworkReservedPayloadSchema>;
export type ArtworkReleasedPayload = z.infer<typeof ArtworkReleasedPayloadSchema>;
export type OrderCreatedPayload = z.infer<typeof OrderCreatedPayloadSchema>;
export type PaymentSucceededPayload = z.infer<typeof PaymentSucceededPayloadSchema>;
export type OrderShippedPayload = z.infer<typeof OrderShippedPayloadSchema>;
export type OrderCompletedPayload = z.infer<typeof OrderCompletedPayloadSchema>;
export type ReturnRequestedPayload = z.infer<typeof ReturnRequestedPayloadSchema>;
export type PaymentFailedPayload = z.infer<typeof PaymentFailedPayloadSchema>;
