import { describe, expect, it } from "vitest";
import { ORDER_AUTO_COMPLETE_HOURS, RETURN_WINDOW_DAYS } from "./index.ts";
import {
  OrderReturnRequestSchema,
  ReturnDecisionRequestSchema,
  AccountSyncRequestSchema,
  ChangePasswordRequestSchema,
  ForgotPasswordRequestSchema,
  ResetPasswordRequestSchema,
  SignupRequestSchema,
  AccountUpdateRequestSchema,
  ArtistArtworkViewsQuerySchema,
  ArtistArtworkViewsResponseSchema,
  ArtistAudienceQuerySchema,
  ArtistEarningsQuerySchema,
  ArtistTopArtworksQuerySchema,
  RevenueTrendQuerySchema,
  ArtistVerificationReviewRequestSchema,
  ArtworkArtistVerificationRequestSchema,
  ArtworkAvailabilityRequestSchema,
  ArtworkCreateRequestSchema,
  ArtworkSearchQuerySchema,
  ArtworkUpdateRequestSchema,
  ArtworkViewRequestSchema,
  RecordArtworkViewResponseSchema,
  ArtworkVerificationReviewRequestSchema,
  CartAddRequestSchema,
  CheckoutClientRequestSchema,
  CheckoutConfirmRequestSchema,
  CheckoutRequestSchema,
  ConfirmReceivedRequestSchema,
  CreateBuyerRoomRequestSchema,
  CreateComplaintRequestSchema,
  CreateExhibitionPlacementRequestSchema,
  CreateExhibitionBuilderPlacementRequestSchema,
  CreateExhibitionBuilderRequestSchema,
  UpdateExhibitionBuilderPlacementRequestSchema,
  UpdateExhibitionBuilderRequestSchema,
  CreateExhibitionRequestSchema,
  CreatePlacementRequestSchema,
  CreateReservationRequestSchema,
  CollectionSchema,
  CollectionsListResponseSchema,
  ImageUploadResponseSchema,
  OrderReviewRequestSchema,
  ResolveComplaintRequestSchema,
  ShipOrderRequestSchema,
  StripeWebhookRelaySchema,
  ToggleFollowRequestSchema,
  ToggleSavedRequestSchema,
  UpdateExhibitionPlacementRequestSchema,
  UpdateExhibitionRequestSchema,
  ExhibitionSceneDocumentSchema,
  parseBody,
} from "./v1.ts";

const uuid1 = "00000000-0000-4000-8000-000000000001";
const uuid2 = "00000000-0000-4000-8000-000000000002";

describe("ArtworkViewRequestSchema", () => {
  const validView = {
    artworkId: uuid1,
    viewedOn: "2026-09-12",
    viewerHash: "a".repeat(64),
  };

  it("accepts a valid privacy-preserving view record", () => {
    expect(ArtworkViewRequestSchema.safeParse(validView).success).toBe(true);
  });

  it("rejects malformed viewer hashes and artwork ids", () => {
    expect(ArtworkViewRequestSchema.safeParse({ ...validView, viewerHash: "visitor-id" }).success).toBe(false);
    expect(ArtworkViewRequestSchema.safeParse({ ...validView, artworkId: "not-a-uuid" }).success).toBe(false);
  });
});

describe("ArtistArtworkViewsQuerySchema", () => {
  it("requires a valid, ordered date range", () => {
    expect(ArtistArtworkViewsQuerySchema.safeParse({ artistId: uuid1, from: "2026-09-01", to: "2026-09-12" }).success).toBe(true);
    expect(ArtistArtworkViewsQuerySchema.safeParse({ artistId: uuid1, from: "2026-09-13", to: "2026-09-12" }).success).toBe(false);
  });
});

describe("artwork view response contracts", () => {
  it("validates the idempotent write result and aggregate response", () => {
    expect(RecordArtworkViewResponseSchema.safeParse({ recorded: false }).success).toBe(true);
    expect(ArtistArtworkViewsResponseSchema.safeParse({
      artistId: uuid1,
      from: "2026-09-01",
      to: "2026-09-12",
      items: [{ artworkId: uuid2, views: 4, lastViewedAt: "2026-09-12 08:30:00+00" }],
      totalViews: 9,
      viewedArtworks: 3,
    }).success).toBe(true);
  });

  it("needs the number of viewed artworks so the list can say it is capped", () => {
    const base = { artistId: uuid1, from: "2026-09-01", to: "2026-09-12", items: [], totalViews: 0 };
    expect(ArtistArtworkViewsResponseSchema.safeParse(base).success).toBe(false);
    expect(ArtistArtworkViewsResponseSchema.safeParse({ ...base, viewedArtworks: 0 }).success).toBe(true);
    expect(ArtistArtworkViewsResponseSchema.safeParse({ ...base, viewedArtworks: -1 }).success).toBe(false);
  });

  it("a complete list must add up exactly; a capped list may only be at most the total", () => {
    const base = { artistId: uuid1, from: "2026-09-01", to: "2026-09-12", items: [{ artworkId: uuid2, views: 4 }] };
    expect(ArtistArtworkViewsResponseSchema.safeParse({ ...base, totalViews: 4, viewedArtworks: 1 }).success).toBe(true);
    expect(ArtistArtworkViewsResponseSchema.safeParse({ ...base, totalViews: 9, viewedArtworks: 1 }).success).toBe(false); // complete list, wrong sum
    expect(ArtistArtworkViewsResponseSchema.safeParse({ ...base, totalViews: 9, viewedArtworks: 5 }).success).toBe(true); // capped
    expect(ArtistArtworkViewsResponseSchema.safeParse({ ...base, totalViews: 3, viewedArtworks: 5 }).success).toBe(false); // total below the listed views
  });

  it("rejects negative view counts", () => {
    expect(ArtistArtworkViewsResponseSchema.safeParse({
      artistId: uuid1,
      from: "2026-09-01",
      to: "2026-09-12",
      items: [{ artworkId: uuid2, views: -1 }],
      viewedArtworks: 1,
      totalViews: 0,
    }).success).toBe(false);
  });

  it("rejects an aggregate total that does not match its artwork rows", () => {
    expect(ArtistArtworkViewsResponseSchema.safeParse({
      artistId: uuid1,
      from: "2026-09-01",
      to: "2026-09-12",
      items: [{ artworkId: uuid2, views: 4 }],
      totalViews: 5,
    }).success).toBe(false);
  });
});

describe("parseBody", () => {
  it("returns success with parsed data on valid input", () => {
    const result = parseBody(CartAddRequestSchema, { buyerId: uuid1, artworkId: uuid2 });
    expect(result).toEqual({ success: true, data: { buyerId: uuid1, artworkId: uuid2 } });
  });

  it("returns a VALIDATION_ERROR with the offending field on invalid input", () => {
    const result = parseBody(CartAddRequestSchema, { buyerId: uuid1 });
    expect(result.success).toBe(false);
    if (result.success) throw new Error("expected failure");
    expect(result.code).toBe("VALIDATION_ERROR");
    expect(result.field).toBe("artworkId");
    expect(result.message).toBeTruthy();
  });

  it("handles a completely malformed body (null / non-object) without throwing", () => {
    const result = parseBody(CartAddRequestSchema, null);
    expect(result.success).toBe(false);
  });
});

describe("exhibition builder Gateway inputs", () => {
  const artworkPlacement = {
    artworkId: uuid1,
    positionX: 0,
    positionY: 1.6,
    positionZ: -4.9,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    scale: 1,
    wallId: "front" as const,
    frameStyle: "dark-wood" as const,
  };

  it("accepts supported room styles and rejects caller-supplied actor identity", () => {
    const base = { title: "Spring works", slug: "spring-works" };
    for (const roomTemplateId of ["white-cube", "warm-gallery", "black-box"]) {
      expect(CreateExhibitionBuilderRequestSchema.safeParse({ ...base, roomTemplateId }).success).toBe(true);
    }
    expect(CreateExhibitionBuilderRequestSchema.safeParse({ ...base, roomTemplateId: "unknown-room" }).success).toBe(false);
    expect(CreateExhibitionBuilderRequestSchema.safeParse({ ...base, roomTemplateId: "white-cube", creatorId: uuid1 }).success).toBe(false);
  });

  it("rejects empty patches, extra actor fields, and transforms outside the gallery", () => {
    expect(UpdateExhibitionBuilderRequestSchema.safeParse({}).success).toBe(false);
    expect(UpdateExhibitionBuilderRequestSchema.safeParse({ status: "published", requesterRole: "admin" }).success).toBe(false);
    expect(CreateExhibitionBuilderPlacementRequestSchema.safeParse({ ...artworkPlacement, positionY: 4 }).success).toBe(false);
    expect(UpdateExhibitionBuilderPlacementRequestSchema.safeParse({ scale: 0 }).success).toBe(false);
    expect(UpdateExhibitionBuilderPlacementRequestSchema.safeParse({}).success).toBe(false);
  });

  it("accepts bounded transforms and frame/wall presets", () => {
    expect(CreateExhibitionBuilderPlacementRequestSchema.safeParse(artworkPlacement).success).toBe(true);
    expect(UpdateExhibitionBuilderPlacementRequestSchema.safeParse({ positionX: 2, wallId: "right" }).success).toBe(true);
  });
});

describe("CollectionsListResponseSchema", () => {
  const validCollection = {
    id: uuid1,
    slug: "warm-minimal",
    title: "Warm Minimal",
    description: "Quiet, sunlit works in bone, clay, and sand for calm, spacious rooms.",
    imageUrl: "/img/col-warm.jpg",
    artworkCount: 3,
  };

  it("accepts a well-formed collections list response", () => {
    expect(CollectionsListResponseSchema.safeParse({ items: [validCollection], total: 1 }).success).toBe(true);
  });

  it("accepts an empty collections list", () => {
    expect(CollectionsListResponseSchema.safeParse({ items: [], total: 0 }).success).toBe(true);
  });

  it("rejects a negative artworkCount (a live-read bug, not a valid state)", () => {
    expect(CollectionSchema.safeParse({ ...validCollection, artworkCount: -1 }).success).toBe(false);
  });

  it("rejects a non-uuid id", () => {
    expect(CollectionSchema.safeParse({ ...validCollection, id: "warm-minimal" }).success).toBe(false);
  });
});

describe("ImageUploadResponseSchema", () => {
  it("accepts a well-formed public URL", () => {
    expect(ImageUploadResponseSchema.safeParse({ url: "https://example.supabase.co/storage/v1/object/public/artwork-images/artist-1/abc.jpg" }).success).toBe(true);
  });

  it("rejects a missing or non-url value", () => {
    expect(ImageUploadResponseSchema.safeParse({}).success).toBe(false);
    expect(ImageUploadResponseSchema.safeParse({ url: "not-a-url" }).success).toBe(false);
  });
});

describe("StripeWebhookRelaySchema", () => {
  it("accepts a well-formed relayed event regardless of the object's exact shape", () => {
    expect(StripeWebhookRelaySchema.safeParse({ id: "evt_123", type: "checkout.session.completed", data: { object: { id: "cs_123", payment_status: "paid" } } }).success).toBe(true);
    expect(StripeWebhookRelaySchema.safeParse({ id: "evt_124", type: "payment_intent.payment_failed", data: { object: { id: "pi_123", metadata: { orderIds: "[]" } } } }).success).toBe(true);
  });

  it("rejects a missing id/type or malformed data", () => {
    expect(StripeWebhookRelaySchema.safeParse({ type: "checkout.session.completed", data: { object: {} } }).success).toBe(false);
    expect(StripeWebhookRelaySchema.safeParse({ id: "evt_123", data: { object: {} } }).success).toBe(false);
    expect(StripeWebhookRelaySchema.safeParse({ id: "evt_123", type: "x", data: {} }).success).toBe(false);
  });
});

describe("ArtworkSearchQuerySchema", () => {
  it("accepts an empty query", () => {
    expect(ArtworkSearchQuerySchema.safeParse({}).success).toBe(true);
  });

  it("coerces minPrice/maxPrice from query-string values", () => {
    const result = ArtworkSearchQuerySchema.safeParse({ minPrice: "100", maxPrice: "500" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toMatchObject({ minPrice: 100, maxPrice: 500 });
  });

  it("rejects a negative price", () => {
    expect(ArtworkSearchQuerySchema.safeParse({ minPrice: "-1" }).success).toBe(false);
  });
});


describe("ArtistEarningsQuerySchema", () => {
  it("defaults period to 'day' on an empty query", () => {
    const result = ArtistEarningsQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.period).toBe("day");
  });

  it("accepts week/month and a from/to date range", () => {
    const result = ArtistEarningsQuerySchema.safeParse({ period: "month", from: "2026-01-01", to: "2026-03-01" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toMatchObject({ period: "month", from: "2026-01-01", to: "2026-03-01" });
  });

  it("rejects an invalid period or a non-date from/to", () => {
    expect(ArtistEarningsQuerySchema.safeParse({ period: "year" }).success).toBe(false);
    expect(ArtistEarningsQuerySchema.safeParse({ from: "not-a-date" }).success).toBe(false);
  });
});

describe("ArtistTopArtworksQuerySchema", () => {
  it("defaults limit to 5 on an empty query", () => {
    const result = ArtistTopArtworksQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.limit).toBe(5);
  });

  it("accepts a limit of 500 and rejects 501", () => {
    expect(ArtistTopArtworksQuerySchema.safeParse({ limit: "500" }).success).toBe(true);
    expect(ArtistTopArtworksQuerySchema.safeParse({ limit: "501" }).success).toBe(false);
  });
});

describe("RevenueTrendQuerySchema", () => {
  it("requires from and to and defaults period to day", () => {
    expect(RevenueTrendQuerySchema.safeParse({ from: "2026-09-01" }).success).toBe(false);
    const result = RevenueTrendQuerySchema.safeParse({ from: "2026-09-01", to: "2026-10-03" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.period).toBe("day");
  });
  it("rejects a bad date and an unknown period", () => {
    expect(RevenueTrendQuerySchema.safeParse({ from: "x", to: "2026-10-03" }).success).toBe(false);
    expect(RevenueTrendQuerySchema.safeParse({ from: "2026-09-01", to: "2026-10-03", period: "year" }).success).toBe(false);
  });
});

describe("ArtistAudienceQuerySchema", () => {
  it("defaults periodDays to 30 on an empty query", () => {
    const result = ArtistAudienceQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.periodDays).toBe(30);
  });

  it("coerces periodDays from a query-string value", () => {
    const result = ArtistAudienceQuerySchema.safeParse({ periodDays: "7" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.periodDays).toBe(7);
  });

  it("rejects a zero, negative, or excessive periodDays", () => {
    expect(ArtistAudienceQuerySchema.safeParse({ periodDays: "0" }).success).toBe(false);
    expect(ArtistAudienceQuerySchema.safeParse({ periodDays: "-5" }).success).toBe(false);
    expect(ArtistAudienceQuerySchema.safeParse({ periodDays: "9999" }).success).toBe(false);
  });
});

describe("CheckoutClientRequestSchema", () => {
  const validAddress = { fullName: "An", address: "1 Hue St", city: "Hanoi", postalCode: "100000", country: "VN", phone: "0901234567" };

  it("accepts a full valid checkout request with no buyerId", () => {
    const result = CheckoutClientRequestSchema.safeParse({ shippingAddress: validAddress, method: "card" });
    expect(result.success).toBe(true);
  });

  it("defaults method to card when omitted", () => {
    const result = CheckoutClientRequestSchema.safeParse({ shippingAddress: validAddress });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.method).toBe("card");
  });

  it("rejects a shipping address missing required fields", () => {
    const result = CheckoutClientRequestSchema.safeParse({ shippingAddress: { fullName: "A" } });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown payment method", () => {
    const result = CheckoutClientRequestSchema.safeParse({ shippingAddress: validAddress, method: "crypto" });
    expect(result.success).toBe(false);
  });
});

describe("CheckoutRequestSchema", () => {
  const validAddress = { fullName: "An", address: "1 Hue St", city: "Hanoi", postalCode: "100000", country: "VN", phone: "0901234567" };

  it("accepts cod, momo and bank_transfer and rejects unknown methods", () => {
    for (const method of ["cod", "momo", "bank_transfer"]) {
      expect(CheckoutRequestSchema.safeParse({ buyerId: uuid1, shippingAddress: validAddress, method }).success).toBe(true);
    }
    expect(CheckoutRequestSchema.safeParse({ buyerId: uuid1, shippingAddress: validAddress, method: "paypal" }).success).toBe(false);
  });

  it("accepts a full valid internal checkout request with a buyerId", () => {
    const result = CheckoutRequestSchema.safeParse({ buyerId: uuid1, shippingAddress: validAddress, method: "card" });
    expect(result.success).toBe(true);
  });

  it("rejects a missing or non-uuid buyerId", () => {
    expect(CheckoutRequestSchema.safeParse({ shippingAddress: validAddress, method: "card" }).success).toBe(false);
    expect(CheckoutRequestSchema.safeParse({ buyerId: "not-a-uuid", shippingAddress: validAddress, method: "card" }).success).toBe(false);
  });
});

describe("CheckoutConfirmRequestSchema", () => {
  it("accepts a non-empty sessionId", () => {
    expect(CheckoutConfirmRequestSchema.safeParse({ sessionId: "cs_test_abc123" }).success).toBe(true);
  });

  it("rejects an empty or missing sessionId", () => {
    expect(CheckoutConfirmRequestSchema.safeParse({ sessionId: "" }).success).toBe(false);
    expect(CheckoutConfirmRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe("AccountSyncRequestSchema / AccountUpdateRequestSchema", () => {
  it("requires a valid uuid authUserId and email", () => {
    expect(AccountSyncRequestSchema.safeParse({ authUserId: uuid1, email: "a@b.com" }).success).toBe(true);
    expect(AccountSyncRequestSchema.safeParse({ authUserId: "not-a-uuid", email: "a@b.com" }).success).toBe(false);
    expect(AccountSyncRequestSchema.safeParse({ authUserId: uuid1, email: "not-an-email" }).success).toBe(false);
  });

  it("requires a non-empty fullName for profile updates", () => {
    expect(AccountUpdateRequestSchema.safeParse({ fullName: "Jane" }).success).toBe(true);
    expect(AccountUpdateRequestSchema.safeParse({ fullName: "" }).success).toBe(false);
    expect(AccountUpdateRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe("ArtworkCreateRequestSchema", () => {
  const minimal = { artistId: uuid1, title: "Piece", medium: "Oil", imageUrl: "https://x/1.jpg", price: 100, widthCm: 10, heightCm: 10 };

  it("applies defaults for optional fields", () => {
    const result = ArtworkCreateRequestSchema.safeParse(minimal);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.currency).toBe("USD");
      expect(result.data.editionType).toBe("original");
      expect(result.data.orientation).toBe("portrait");
      expect(result.data.dominantColors).toEqual([]);
      expect(result.data.style).toEqual([]);
      expect(result.data.year).toBe(new Date().getFullYear());
    }
  });

  it("rejects non-positive price/dimensions", () => {
    expect(ArtworkCreateRequestSchema.safeParse({ ...minimal, price: 0 }).success).toBe(false);
    expect(ArtworkCreateRequestSchema.safeParse({ ...minimal, widthCm: -1 }).success).toBe(false);
  });

  it("rejects an invalid editionType/orientation", () => {
    expect(ArtworkCreateRequestSchema.safeParse({ ...minimal, editionType: "unique" }).success).toBe(false);
    expect(ArtworkCreateRequestSchema.safeParse({ ...minimal, orientation: "diagonal" }).success).toBe(false);
  });
});

describe("ArtworkUpdateRequestSchema", () => {
  it("accepts a fully empty patch (no-op update)", () => {
    expect(ArtworkUpdateRequestSchema.safeParse({}).success).toBe(true);
  });

  it("rejects an empty title when provided", () => {
    expect(ArtworkUpdateRequestSchema.safeParse({ title: "" }).success).toBe(false);
  });
});

describe("ArtworkAvailabilityRequestSchema", () => {
  it("only accepts the three known availability values", () => {
    for (const value of ["available", "reserved", "sold"]) {
      expect(ArtworkAvailabilityRequestSchema.safeParse({ availability: value }).success).toBe(true);
    }
    expect(ArtworkAvailabilityRequestSchema.safeParse({ availability: "hidden" }).success).toBe(false);
  });
});

describe("ArtworkArtistVerificationRequestSchema", () => {
  it("accepts verified/rejected with an optional reviewerId", () => {
    expect(ArtworkArtistVerificationRequestSchema.safeParse({ status: "verified" }).success).toBe(true);
    expect(ArtworkArtistVerificationRequestSchema.safeParse({ status: "rejected", reviewerId: uuid1 }).success).toBe(true);
  });
});

describe("ShipOrderRequestSchema / ConfirmReceivedRequestSchema / OrderReviewRequestSchema", () => {
  it("requires artistId to ship; the server assigns the waybill", () => {
    expect(ShipOrderRequestSchema.safeParse({ artistId: uuid1 }).success).toBe(true);
    expect(ShipOrderRequestSchema.safeParse({}).success).toBe(false);
    expect(ShipOrderRequestSchema.safeParse({ artistId: "not-a-uuid" }).success).toBe(false);
  });

  it("requires a valid buyerId to confirm receipt", () => {
    expect(ConfirmReceivedRequestSchema.safeParse({ buyerId: uuid1 }).success).toBe(true);
    expect(ConfirmReceivedRequestSchema.safeParse({}).success).toBe(false);
  });

  it("bounds rating to 1-5 and coerces numeric strings", () => {
    expect(OrderReviewRequestSchema.safeParse({ buyerId: uuid1, rating: "5" }).success).toBe(true);
    expect(OrderReviewRequestSchema.safeParse({ buyerId: uuid1, rating: 0 }).success).toBe(false);
    expect(OrderReviewRequestSchema.safeParse({ buyerId: uuid1, rating: 6 }).success).toBe(false);
  });
});

describe("ToggleSavedRequestSchema / ToggleFollowRequestSchema", () => {
  it("requires both ids as valid uuids", () => {
    expect(ToggleSavedRequestSchema.safeParse({ buyerId: uuid1, artworkId: uuid2 }).success).toBe(true);
    expect(ToggleFollowRequestSchema.safeParse({ buyerId: uuid1, artistId: "x" }).success).toBe(false);
  });
});

describe("ArtworkVerificationReviewRequestSchema / ArtistVerificationReviewRequestSchema", () => {
  it("allows verifying without a note", () => {
    expect(ArtworkVerificationReviewRequestSchema.safeParse({ reviewerAuthUserId: uuid1, status: "verified" }).success).toBe(true);
    expect(ArtistVerificationReviewRequestSchema.safeParse({ status: "verified" }).success).toBe(true);
  });

  it("requires a non-empty note when rejecting", () => {
    const artworkResult = ArtworkVerificationReviewRequestSchema.safeParse({ reviewerAuthUserId: uuid1, status: "rejected" });
    expect(artworkResult.success).toBe(false);
    if (!artworkResult.success) expect(artworkResult.error.issues[0]?.path).toEqual(["note"]);

    const artistResult = ArtistVerificationReviewRequestSchema.safeParse({ status: "rejected", note: "  " });
    expect(artistResult.success).toBe(false);
  });

  it("accepts rejection once a note is supplied", () => {
    expect(ArtworkVerificationReviewRequestSchema.safeParse({ reviewerAuthUserId: uuid1, status: "rejected", note: "Not signed" }).success).toBe(true);
  });
});

describe("CreateReservationRequestSchema", () => {
  it("requires both artworkId and buyerId as valid uuids", () => {
    expect(CreateReservationRequestSchema.safeParse({ artworkId: uuid1, buyerId: uuid2 }).success).toBe(true);
    expect(CreateReservationRequestSchema.safeParse({ artworkId: uuid1 }).success).toBe(false);
    expect(CreateReservationRequestSchema.safeParse({ artworkId: "x", buyerId: uuid2 }).success).toBe(false);
  });
});

describe("CreateBuyerRoomRequestSchema / CreatePlacementRequestSchema", () => {
  it("requires name and roomType to create a room", () => {
    expect(CreateBuyerRoomRequestSchema.safeParse({ buyerId: uuid1, name: "Living", roomType: "living" }).success).toBe(true);
    expect(CreateBuyerRoomRequestSchema.safeParse({ buyerId: uuid1, name: "", roomType: "living" }).success).toBe(false);
  });

  it("allows omitting placement transform fields", () => {
    expect(CreatePlacementRequestSchema.safeParse({ buyerId: uuid1, artworkId: uuid2 }).success).toBe(true);
  });
});

describe("CreateExhibitionRequestSchema / UpdateExhibitionRequestSchema", () => {
  const validCreate = {
    creatorType: "artist" as const,
    creatorId: uuid1,
    title: "Echoes of Summer",
    slug: "echoes-of-summer",
    roomTemplateId: "white-cube",
  };

  it("accepts a valid exhibition creation request", () => {
    expect(CreateExhibitionRequestSchema.safeParse(validCreate).success).toBe(true);
  });
  it("accepts the supported gallery templates and rejects unknown templates", () => {
    for (const roomTemplateId of ["white-cube", "warm-gallery", "black-box"]) {
      expect(CreateExhibitionRequestSchema.safeParse({ ...validCreate, roomTemplateId }).success).toBe(true);
      expect(UpdateExhibitionRequestSchema.safeParse({ requesterId: uuid1, requesterRole: "artist", roomTemplateId }).success).toBe(true);
    }
    expect(CreateExhibitionRequestSchema.safeParse({ ...validCreate, roomTemplateId: "unknown-room" }).success).toBe(false);
    expect(UpdateExhibitionRequestSchema.safeParse({ requesterId: uuid1, requesterRole: "artist", roomTemplateId: "unknown-room" }).success).toBe(false);
  });


  it("rejects a slug with uppercase letters, spaces, or underscores", () => {
    expect(CreateExhibitionRequestSchema.safeParse({ ...validCreate, slug: "Echoes Of Summer" }).success).toBe(false);
    expect(CreateExhibitionRequestSchema.safeParse({ ...validCreate, slug: "echoes_of_summer" }).success).toBe(false);
  });

  it("rejects an empty title", () => {
    expect(CreateExhibitionRequestSchema.safeParse({ ...validCreate, title: "" }).success).toBe(false);
  });

  it("only accepts artist/admin as creatorType", () => {
    expect(CreateExhibitionRequestSchema.safeParse({ ...validCreate, creatorType: "buyer" }).success).toBe(false);
  });

  it("allows a partial update carrying the requester's identity", () => {
    expect(UpdateExhibitionRequestSchema.safeParse({ requesterId: uuid1, requesterRole: "artist", status: "published" }).success).toBe(true);
    expect(UpdateExhibitionRequestSchema.safeParse({ requesterId: uuid1, requesterRole: "admin" }).success).toBe(true);
  });

  it("rejects an update missing the requester's identity", () => {
    expect(UpdateExhibitionRequestSchema.safeParse({ status: "published" }).success).toBe(false);
  });
});

describe("CreateExhibitionPlacementRequestSchema / UpdateExhibitionPlacementRequestSchema", () => {
  it("allows omitting transform fields beyond the required identity and artwork", () => {
    expect(
      CreateExhibitionPlacementRequestSchema.safeParse({ requesterId: uuid1, requesterRole: "artist", artworkId: uuid2 }).success,
    ).toBe(true);
  });

  it("requires artworkId to be a uuid", () => {
    expect(
      CreateExhibitionPlacementRequestSchema.safeParse({ requesterId: uuid1, requesterRole: "artist", artworkId: "not-a-uuid" }).success,
    ).toBe(false);
  });

  it("allows a transform-only update carrying the requester's identity", () => {
    expect(
      UpdateExhibitionPlacementRequestSchema.safeParse({ requesterId: uuid1, requesterRole: "admin", positionX: 1.5, rotationY: 90 }).success,
    ).toBe(true);
  });
});

describe("CreateComplaintRequestSchema / ResolveComplaintRequestSchema", () => {
  it("requires a non-empty reason", () => {
    expect(CreateComplaintRequestSchema.safeParse({ reporterId: uuid1, orderId: uuid2, reason: "Late" }).success).toBe(true);
    expect(CreateComplaintRequestSchema.safeParse({ reporterId: uuid1, orderId: uuid2, reason: "" }).success).toBe(false);
  });

  it("only accepts resolved/rejected as a resolution status", () => {
    expect(ResolveComplaintRequestSchema.safeParse({ status: "resolved" }).success).toBe(true);
    expect(ResolveComplaintRequestSchema.safeParse({ status: "open" }).success).toBe(false);
  });
});

describe("ExhibitionSceneDocumentSchema", () => {
  const scene = {
    version: 1 as const,
    activeLevelId: "ground-level",
    levels: [{ id: "ground-level", name: "Ground level", elevation: 0, floor: { width: 20, depth: 20 } }],
    walls: [{ id: "wall-1", levelId: "ground-level", start: [-2, -1], end: [2, -1], height: 4, thickness: 0.15 }],
  };

  it("accepts a valid exhibition scene document", () => {
    expect(ExhibitionSceneDocumentSchema.safeParse(scene).success).toBe(true);
  });

  it("rejects walls that reference an unknown level", () => {
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, walls: [{ ...scene.walls[0], levelId: "missing" }] }).success).toBe(false);
  });

  it("accepts wall-attached single and double doors and rejects unknown walls", () => {
    const doors = [
      { id: "door-1", levelId: "ground-level", wallId: "wall-1", type: "single", along: 1 },
      { id: "door-2", levelId: "ground-level", wallId: "wall-1", type: "double", along: 3 },
    ] as const;
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, doors }).success).toBe(true);
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, doors: [{ ...doors[0], wallId: "missing" }] }).success).toBe(false);
  });

  it("accepts optional scene style and rejects invalid style values", () => {
    const style = {
      wallColor: "#112233", floorColor: "#223344", ceilingColor: "#334455", environmentColor: "#445566", lightColor: "#ffffff",
      wallMaterial: "matte", floorMaterial: "satin", ambientLightIntensity: 1.2, directionalLightIntensity: 2.4,
    } as const;
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, style }).success).toBe(true);
    expect(ExhibitionSceneDocumentSchema.safeParse({ ...scene, style: { ...style, floorMaterial: "fabric" } }).success).toBe(false);
  });
});

describe("AI provenance in ArtworkCreateRequestSchema", () => {
  const base = { artistId: uuid1, title: "Piece", medium: "Digital", imageUrl: "https://x/1.png", widthCm: 10, heightCm: 10 };

  it("treats an artwork as human-made unless declared otherwise", () => {
    const result = ArtworkCreateRequestSchema.safeParse({ ...base, price: 100 });
    expect(result.success && result.data.creationMethod).toBe("human");
  });

  it("lets an AI-generated work have no price, but asks for its tool and prompt", () => {
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 0, creationMethod: "ai_generated", aiTool: "ChatGPT", aiPrompt: "a red fox at dawn" }).success).toBe(true);
    const noPrompt = ArtworkCreateRequestSchema.safeParse({ ...base, price: 0, creationMethod: "ai_generated", aiTool: "ChatGPT" });
    expect(noPrompt.success).toBe(false);
    expect(noPrompt.error?.issues[0]?.path).toEqual(["aiPrompt"]);
    const noTool = ArtworkCreateRequestSchema.safeParse({ ...base, price: 0, creationMethod: "ai_generated", aiPrompt: "a fox" });
    expect(noTool.error?.issues[0]?.path).toEqual(["aiTool"]);
  });

  it("still requires a positive price for a human or AI-assisted work", () => {
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 0 }).success).toBe(false);
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 0, creationMethod: "ai_assisted" }).success).toBe(false);
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 50, creationMethod: "ai_assisted" }).success).toBe(true);
  });

  it("rejects an unknown creation method and out-of-range detector values", () => {
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 5, creationMethod: "robot" }).success).toBe(false);
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 5, aiScore: 1.5 }).success).toBe(false);
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 5, phash: "12abc" }).success).toBe(false);
    expect(ArtworkCreateRequestSchema.safeParse({ ...base, price: 5, phash: "-9223372036854775808" }).success).toBe(true);
  });
});

describe("AI provenance in ArtworkUpdateRequestSchema", () => {
  it("leaves the creation method alone when an edit does not mention it", () => {
    const result = ArtworkUpdateRequestSchema.safeParse({ title: "New title" });
    expect(result.success && result.data.creationMethod).toBeUndefined();
  });
  it("accepts a new declaration", () => {
    expect(ArtworkUpdateRequestSchema.safeParse({ creationMethod: "ai_generated", aiTool: "Gemini", aiPrompt: "x" }).success).toBe(true);
  });
});

describe("AI label disputes", () => {
  it("a dispute must name the artwork and may carry the detector result", () => {
    expect(CreateComplaintRequestSchema.safeParse({ reporterId: uuid1, artworkId: uuid2, reason: "I painted it", kind: "ai_flag_dispute", aiScore: 0.93, aiModel: "m" }).success).toBe(true);
    expect(CreateComplaintRequestSchema.safeParse({ reporterId: uuid1, orderId: uuid2, reason: "x", kind: "ai_flag_dispute" }).success).toBe(false);
  });
  it("an admin decision may name the reviewer", () => {
    expect(ResolveComplaintRequestSchema.safeParse({ status: "resolved", reviewerId: uuid1 }).success).toBe(true);
    expect(ResolveComplaintRequestSchema.safeParse({ status: "resolved", reviewerId: "nope" }).success).toBe(false);
  });
});

describe("AI exhibitions in the builder schema", () => {
  const base = { title: "T", slug: "t", roomTemplateId: "white-cube" };
  it("accepts a content kind and fill mode", () => {
    expect(CreateExhibitionBuilderRequestSchema.safeParse({ ...base, type: "public", contentKind: "ai", fillMode: "open_call" }).success).toBe(true);
    expect(CreateExhibitionBuilderRequestSchema.safeParse({ ...base, contentKind: "robot" }).success).toBe(false);
    expect(CreateExhibitionBuilderRequestSchema.safeParse({ ...base, fillMode: "sometimes" }).success).toBe(false);
  });
});

describe("ChangePasswordRequestSchema", () => {
  it("takes the current password as typed (older accounts have short ones) and a new one of at least 8 characters", () => {
    expect(ChangePasswordRequestSchema.safeParse({ currentPassword: "123456", newPassword: "longer-secret" }).success).toBe(true);
    expect(ChangePasswordRequestSchema.safeParse({ currentPassword: "", newPassword: "longer-secret" }).success).toBe(false);
    const short = ChangePasswordRequestSchema.safeParse({ currentPassword: "123456", newPassword: "short" });
    expect(short.success).toBe(false);
    expect(!short.success && short.error.issues[0].message).toBe("New password must be at least 8 characters");
  });

  it("refuses a new password that is the same as the current one", () => {
    const same = ChangePasswordRequestSchema.safeParse({ currentPassword: "same-password", newPassword: "same-password" });
    expect(same.success).toBe(false);
    expect(!same.success && same.error.issues[0].message).toBe("New password must be different from the current one");
  });
});

describe("lengths that cannot be abused", () => {
  const longEmail = `${"a".repeat(250)}@example.com`;
  it("refuses an e-mail address longer than 254 characters on sign-up, forgot and reset (it becomes a rate-limit key)", () => {
    expect(ForgotPasswordRequestSchema.safeParse({ email: longEmail }).success).toBe(false);
    expect(ResetPasswordRequestSchema.safeParse({ email: longEmail, code: "123456", newPassword: "longer-secret" }).success).toBe(false);
    expect(SignupRequestSchema.safeParse({ email: longEmail, password: "longer-secret", fullName: "A" }).success).toBe(false);
    expect(ForgotPasswordRequestSchema.safeParse({ email: `${"a".repeat(64)}@example.com` }).success).toBe(true);
  });

  it("refuses a new password over 72 characters and a current password over 128", () => {
    expect(ChangePasswordRequestSchema.safeParse({ currentPassword: "x", newPassword: "a".repeat(73) }).success).toBe(false);
    expect(ChangePasswordRequestSchema.safeParse({ currentPassword: "x", newPassword: "a".repeat(72) }).success).toBe(true);
    expect(ChangePasswordRequestSchema.safeParse({ currentPassword: "x".repeat(129), newPassword: "longer-secret" }).success).toBe(false);
    expect(ResetPasswordRequestSchema.safeParse({ email: "a@b.com", code: "123456", newPassword: "a".repeat(73) }).success).toBe(false);
  });

  it("takes a reset code pasted with spaces or dashes as the same code", () => {
    for (const pasted of ["123 456", "123-456", " 123456 ", "12 34 56"]) {
      expect(ResetPasswordRequestSchema.parse({ email: "a@b.com", code: pasted, newPassword: "longer-secret" }).code).toBe("123456");
    }
    expect(ResetPasswordRequestSchema.safeParse({ email: "a@b.com", code: "12-ab-56", newPassword: "longer-secret" }).success).toBe(false);
  });
});

describe("ForgotPasswordRequestSchema / ResetPasswordRequestSchema", () => {
  it("takes an e-mail address, trimmed and lower-cased", () => {
    expect(ForgotPasswordRequestSchema.parse({ email: "  Vui1@Gmail.com " }).email).toBe("vui1@gmail.com");
    expect(ForgotPasswordRequestSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
  });

  it("needs the numeric code from the e-mail and a new password of at least 8 characters", () => {
    const ok = { email: "a@b.com", code: "123456", newPassword: "longer-secret" };
    expect(ResetPasswordRequestSchema.safeParse(ok).success).toBe(true);
    expect(ResetPasswordRequestSchema.parse({ ...ok, code: " 123456 " }).code).toBe("123456");
    for (const code of ["", "12345", "12a456", "12345678901"]) expect(ResetPasswordRequestSchema.safeParse({ ...ok, code }).success).toBe(false);
    expect(ResetPasswordRequestSchema.safeParse({ ...ok, newPassword: "short" }).success).toBe(false);
  });
});

describe("order completion and returns", () => {
  it("pins the two windows from the spec", () => {
    expect(ORDER_AUTO_COMPLETE_HOURS).toBe(48);
    expect(RETURN_WINDOW_DAYS).toBe(7);
  });
  it("a return request needs the buyer and a reason of 1 to 2000 characters", () => {
    expect(OrderReturnRequestSchema.safeParse({ buyerId: uuid1, reason: "arrived cracked" }).success).toBe(true);
    expect(OrderReturnRequestSchema.safeParse({ buyerId: uuid1, reason: "   " }).success).toBe(false);
    expect(OrderReturnRequestSchema.safeParse({ buyerId: uuid1, reason: "x".repeat(2001) }).success).toBe(false);
    expect(OrderReturnRequestSchema.safeParse({ buyerId: uuid1, reason: "x".repeat(2000) }).success).toBe(true);
  });
  it("a return decision is an explicit yes or no", () => {
    expect(ReturnDecisionRequestSchema.safeParse({ approved: false }).success).toBe(true);
    expect(ReturnDecisionRequestSchema.safeParse({}).success).toBe(false);
  });
  it("a return cannot be filed as a complaint: it comes from the order's own request, never from the complaint API", () => {
    expect(CreateComplaintRequestSchema.safeParse({ reporterId: uuid1, orderId: uuid2, reason: "cracked", kind: "return" }).success).toBe(false);
    expect(CreateComplaintRequestSchema.safeParse({ reporterId: uuid1, orderId: uuid2, reason: "cracked", kind: "report" }).success).toBe(true);
  });
});
