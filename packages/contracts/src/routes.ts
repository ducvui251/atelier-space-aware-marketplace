import type { ZodType } from "zod";
import {
  ArtistArtworkListQuerySchema,
  AccountSyncRequestSchema,
  AccountUpdateRequestSchema,
  AdminArtistsQuerySchema,
  AdminArtworksQuerySchema,
  AdminOrdersQuerySchema,
  AdminUsersQuerySchema,
  AdminUserListQuerySchema,
  AccountUserIdsQuerySchema,
  SuspendUserRequestSchema,
  ReactivateUserRequestSchema,
  ArtistArtworkViewsQuerySchema,
  ArtistArtworkViewsResponseSchema,
  ArtworkViewLogQuerySchema,
  ArtistFollowersQuerySchema,
  ArtistFollowersResponseSchema,
  AccountNamesQuerySchema,
  NotificationRecipientSchema,
  NotificationListResponseSchema,
  NotificationReadRequestSchema,
  ArtworkPublishedNotifyRequestSchema,
  AccountNamesResponseSchema,
  ArtworkViewLogResponseSchema,
  ArtistAudienceQuerySchema,
  ArtistEarningsQuerySchema,
  ArtistProfileUpdateRequestSchema,
  ArtistTopArtworksQuerySchema,
  RevenueTrendQuerySchema,
  ArtistVerificationReviewRequestSchema,
  ArtworkArtistVerificationRequestSchema,
  ArtworkViewRequestSchema,
  RecordArtworkViewResponseSchema,
  ArtworkAvailabilityRequestSchema,
  ArtworkCreateRequestSchema,
  FitzArtworkImportRequestSchema,
  PremadeArtworkImportRequestSchema,
  ArtworkSearchQuerySchema,
  ArtworkUpdateRequestSchema,
  ArtworkVerificationReviewRequestSchema,
  CartAddRequestSchema,
  CheckoutCancelRequestSchema,
  CheckoutConfirmRequestSchema,
  CheckoutRequestSchema,
  ConfirmReceivedRequestSchema,
  CreateBuyerRoomRequestSchema,
  CreateComplaintRequestSchema,
  CreateExhibitionPlacementRequestSchema,
  CreateExhibitionRequestSchema,
  ExhibitionContributionRequestSchema,
  CreatePlacementRequestSchema,
  CreateReservationRequestSchema,
  EnsureArtistProfileRequestSchema,
  OrderReviewRequestSchema,
  ResolveComplaintRequestSchema,
  ShippingQuoteRequestSchema,
  ShipOrderRequestSchema,
  StripeWebhookRelaySchema,
  ToggleFollowRequestSchema,
  ToggleSavedRequestSchema,
  UpdateExhibitionPlacementRequestSchema,
  UpdateExhibitionRequestSchema,
} from "./v1.ts";
import { ExploreFeaturedResponseSchema, ExploreQuerySchema } from "./explore.ts";
import type { ServiceName } from "./index.ts";

/**
 * The single source of truth for "every listed internal route"
 * (MICROSERVICE_100_PLAN.md Phase 3). `openapi:generate` reads this table
 * to emit openapi.json — the doc is only ever as stale as this file, which
 * is also what route handlers should be checked against in review.
 */
export interface RouteDefinition {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  service: ServiceName;
  summary: string;
  auth: "public" | "internal";
  requestSchema?: ZodType;
  requestLocation?: "body" | "query";
  responseSchema?: ZodType;
  successStatus: number;
  errorStatuses: number[];
}

export const ROUTES: RouteDefinition[] = [
  // account
  { method: "GET", path: "/v1/account/me", service: "account", summary: "Get the caller's account profile (identity from a signed x-principal header, G-19)", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "POST", path: "/v1/account/users/sync", service: "account", summary: "Idempotently sync a Supabase identity to an account profile", auth: "internal", requestSchema: AccountSyncRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "PATCH", path: "/v1/account/me", service: "account", summary: "Update the caller's own profile (identity from a signed x-principal header, G-19)", auth: "internal", requestSchema: AccountUpdateRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "GET", path: "/v1/account/users", service: "account", summary: "List accounts by role with search, status and registration-date filters, paginated (admin)", auth: "internal", requestSchema: AdminUsersQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/account/users/by-ids", service: "account", summary: "Account lookups (email, suspension) for a batch of internal user ids (admin)", auth: "internal", requestSchema: AccountUserIdsQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/account/users/{id}", service: "account", summary: "One account with its admin action history (admin)", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "POST", path: "/v1/account/users/{id}/suspend", service: "account", summary: "Suspend an account with a reason; idempotent (admin)", auth: "internal", requestSchema: SuspendUserRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403, 404] },
  { method: "POST", path: "/v1/account/users/{id}/reactivate", service: "account", summary: "Lift a suspension; idempotent (admin)", auth: "internal", requestSchema: ReactivateUserRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403, 404] },
  { method: "GET", path: "/v1/account/users/names", service: "account", summary: "Display names for a batch of user ids (no contact details)", auth: "internal", requestSchema: AccountNamesQuerySchema, requestLocation: "query", responseSchema: AccountNamesResponseSchema, successStatus: 200, errorStatuses: [400, 401] },

  // catalog-discovery
  { method: "GET", path: "/v1/catalog/artworks", service: "catalog-discovery", summary: "Search the catalog read model", auth: "internal", requestSchema: ArtworkSearchQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/catalog/collections", service: "catalog-discovery", summary: "List curated collections with live artwork counts", auth: "internal", successStatus: 200, errorStatuses: [401, 500] },
  { method: "GET", path: "/v1/catalog/collections/{slug}", service: "catalog-discovery", summary: "Get one curated collection with its artworks", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },

  // artist-artwork
  { method: "GET", path: "/v1/artist-artwork/artworks", service: "artist-artwork", summary: "List canonical artworks", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/artist-artwork/artworks/admin", service: "artist-artwork", summary: "List every artwork platform-wide, optionally filtered by verification status, paginated (admin)", auth: "internal", requestSchema: AdminArtworksQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/artist-artwork/verification-counts", service: "artist-artwork", summary: "Cheap grouped COUNT of artists/artworks by verification status — for stats, not listing", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/artist-artwork/pricing", service: "artist-artwork", summary: "Storewide sale settings, status (live/scheduled/off) and the last 5 changes", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/artist-artwork/pricing/active", service: "artist-artwork", summary: "The sale if one is live right now, otherwise null (read by catalog-discovery)", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/artist-artwork/artist/artworks", service: "artist-artwork", summary: "List one artist's artworks", auth: "internal", requestSchema: ArtistArtworkListQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/artist-artwork/artworks/{id}", service: "artist-artwork", summary: "Get canonical artwork detail", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "GET", path: "/v1/artist-artwork/artists/artwork-counts", service: "artist-artwork", summary: "Artwork count per artist for a batch of artist ids (admin)", auth: "internal", requestSchema: AccountUserIdsQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/artist-artwork/artists", service: "artist-artwork", summary: "List artist profiles", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/artist-artwork/artists/by-user/{userId}", service: "artist-artwork", summary: "Look up the artist profile owned by an Account user", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "POST", path: "/v1/artist-artwork/artists/by-user/{userId}", service: "artist-artwork", summary: "Idempotently provision the artist profile for an Account user (G-06 signup)", auth: "internal", requestSchema: EnsureArtistProfileRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/artist-artwork/artists/{id}", service: "artist-artwork", summary: "Get artist profile detail", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "PATCH", path: "/v1/artist-artwork/artworks/{id}/verification", service: "artist-artwork", summary: "Apply a verification decision to an artwork's projection", auth: "internal", requestSchema: ArtworkArtistVerificationRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "PATCH", path: "/v1/artist-artwork/artists/{id}/verification", service: "artist-artwork", summary: "Apply a verification decision to an artist's projection", auth: "internal", requestSchema: ArtworkArtistVerificationRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "PATCH", path: "/v1/artist-artwork/artists/{id}", service: "artist-artwork", summary: "Self-service update of the caller's own artist profile (name, bio, portfolio, avatar)", auth: "internal", requestSchema: ArtistProfileUpdateRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "PATCH", path: "/v1/artist-artwork/artworks/{id}/availability", service: "artist-artwork", summary: "Transition an artwork's availability", auth: "internal", requestSchema: ArtworkAvailabilityRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 409] },
  { method: "GET", path: "/v1/artist-artwork/imports/premade", service: "artist-artwork", summary: "Resolve verified premade gallery artworks by stable source identity", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/artist-artwork/imports/premade", service: "artist-artwork", summary: "Idempotently import a curated premade gallery artwork", auth: "internal", requestSchema: PremadeArtworkImportRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/artist-artwork/imports/fitz", service: "artist-artwork", summary: "Resolve verified Fitzwilliam catalog records by durable source identity", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/artist-artwork/imports/fitz", service: "artist-artwork", summary: "Idempotently import a curated Fitzwilliam demo artwork and historical creator", auth: "internal", requestSchema: FitzArtworkImportRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/artist-artwork/artworks", service: "artist-artwork", summary: "Create an artist-owned artwork listing", auth: "internal", requestSchema: ArtworkCreateRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401] },
  { method: "PATCH", path: "/v1/artist-artwork/artworks/{id}", service: "artist-artwork", summary: "Update artwork metadata (resets verification to pending)", auth: "internal", requestSchema: ArtworkUpdateRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "POST", path: "/v1/artist-artwork/reservations", service: "artist-artwork", summary: "Atomically reserve an available artwork ahead of checkout", auth: "internal", requestSchema: CreateReservationRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401, 409] },
  { method: "POST", path: "/v1/artist-artwork/reservations/{id}/commit", service: "artist-artwork", summary: "Commit a held reservation to sold (only if unexpired)", auth: "internal", successStatus: 200, errorStatuses: [401, 409] },
  { method: "POST", path: "/v1/artist-artwork/reservations/{id}/release", service: "artist-artwork", summary: "Release a held reservation back to available (idempotent)", auth: "internal", successStatus: 200, errorStatuses: [401] },

  // commerce
  { method: "GET", path: "/v1/commerce/cart", service: "commerce", summary: "Get the buyer's cart", auth: "internal", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/commerce/cart", service: "commerce", summary: "Add an artwork to the buyer's cart", auth: "internal", requestSchema: CartAddRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401] },
  { method: "DELETE", path: "/v1/commerce/cart/{artworkId}", service: "commerce", summary: "Remove an artwork from the buyer's cart", auth: "internal", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/commerce/checkout", service: "commerce", summary: "Checkout the buyer's cart (fixed-price, idempotent)", auth: "internal", requestSchema: CheckoutRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401, 409] },
  { method: "POST", path: "/v1/commerce/checkout/confirm", service: "commerce", summary: "Confirm a Stripe Checkout Session and finalize the order (idempotent)", auth: "internal", requestSchema: CheckoutConfirmRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404, 409] },
  { method: "POST", path: "/v1/commerce/checkout/cancel", service: "commerce", summary: "Release the reservation and cancel pending orders for a checkout session the buyer exited (idempotent)", auth: "internal", requestSchema: CheckoutCancelRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/commerce/shipping/quote", service: "commerce", summary: "Preview the shipping fee checkout will charge for a set of artworks (§ shipping Phase 2)", auth: "internal", requestSchema: ShippingQuoteRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "POST", path: "/v1/commerce/payments/webhook", service: "commerce", summary: "Receive a Gateway-relayed, already signature-verified Stripe webhook event (idempotent by provider event ID, G-04)", auth: "internal", requestSchema: StripeWebhookRelaySchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/commerce/stats", service: "commerce", summary: "Aggregate order/revenue stats", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/commerce/revenue-trend", service: "commerce", summary: "Paid revenue per day/week/month over a range, every bucket present (0 when empty), bucketed in UTC", auth: "internal", requestSchema: RevenueTrendQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/commerce/orders", service: "commerce", summary: "List the buyer's own orders", auth: "internal", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/commerce/orders/{id}/resume-checkout", service: "commerce", summary: "Resume an open Stripe checkout for the buyer's order", auth: "internal", successStatus: 200, errorStatuses: [400, 401, 404, 409] },
  { method: "GET", path: "/v1/commerce/artist-orders", service: "commerce", summary: "List orders for an artist's artworks", auth: "internal", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/commerce/artist-earnings", service: "commerce", summary: "Per-artist earnings aggregate: received/pending-payment/refunded totals, order status counts, revenue trend (§4.7)", auth: "internal", requestSchema: ArtistEarningsQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/commerce/artist-top-artworks", service: "commerce", summary: "Top-selling artwork for an artist, gated on completed orders (§4.7)", auth: "internal", requestSchema: ArtistTopArtworksQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/commerce/orders/admin", service: "commerce", summary: "List every order platform-wide with shipment detail, paginated (admin)", auth: "internal", requestSchema: AdminOrdersQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/commerce/orders/buyer-stats", service: "commerce", summary: "Paid order count and total spent for a batch of buyer auth ids (admin)", auth: "internal", requestSchema: AccountUserIdsQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/commerce/orders/{id}/ship", service: "commerce", summary: "Mark an order shipped (artist-owned)", auth: "internal", requestSchema: ShipOrderRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403] },
  { method: "GET", path: "/v1/commerce/orders/{id}/tracking", service: "commerce", summary: "Live tracking status from Shippo for a shipped order (buyer- or artist-owned)", auth: "internal", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "POST", path: "/v1/commerce/orders/{id}/confirm-received", service: "commerce", summary: "Buyer confirms receipt of a shipped order", auth: "internal", requestSchema: ConfirmReceivedRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 409] },
  { method: "POST", path: "/v1/commerce/orders/{id}/reviews", service: "commerce", summary: "Leave a review on a completed order", auth: "internal", requestSchema: OrderReviewRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 409] },

  // recommendation
  { method: "GET", path: "/v1/recommendation/recommendations", service: "recommendation", summary: "Get ranked recommendations (personalized or curated)", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/recommendation/saved", service: "recommendation", summary: "List the buyer's saved artworks", auth: "internal", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/recommendation/saved", service: "recommendation", summary: "Toggle save/unsave for an artwork", auth: "internal", requestSchema: ToggleSavedRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/recommendation/follows", service: "recommendation", summary: "List the artists the buyer follows", auth: "internal", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/recommendation/follows", service: "recommendation", summary: "Toggle follow/unfollow for an artist", auth: "internal", requestSchema: ToggleFollowRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/recommendation/artist-audience", service: "recommendation", summary: "Follower count and growth vs a previous period (§4.7)", auth: "internal", requestSchema: ArtistAudienceQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/recommendation/artist-saves", service: "recommendation", summary: "Per-artwork save counts for an artist's own artworks (§4.7)", auth: "internal", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/recommendation/artwork-views", service: "recommendation", summary: "Idempotently record one privacy-preserving artwork detail view per viewer and UTC day", auth: "internal", requestSchema: ArtworkViewRequestSchema, requestLocation: "body", responseSchema: RecordArtworkViewResponseSchema, successStatus: 200, errorStatuses: [400, 401, 500] },
  { method: "GET", path: "/v1/recommendation/artist-views", service: "recommendation", summary: "Per-artwork unique daily view counts for an artist and date range", auth: "internal", requestSchema: ArtistArtworkViewsQuerySchema, requestLocation: "query", responseSchema: ArtistArtworkViewsResponseSchema, successStatus: 200, errorStatuses: [400, 401, 500, 503] },
  { method: "GET", path: "/v1/recommendation/artist-view-log", service: "recommendation", summary: "Timestamps of the recorded views of one of an artist's artworks in a date range", auth: "internal", requestSchema: ArtworkViewLogQuerySchema, requestLocation: "query", responseSchema: ArtworkViewLogResponseSchema, successStatus: 200, errorStatuses: [400, 401, 403, 500, 503] },
  { method: "GET", path: "/v1/recommendation/artist-followers", service: "recommendation", summary: "An artist's followers (newest first) with follow dates and the number gained in a date range", auth: "internal", requestSchema: ArtistFollowersQuerySchema, requestLocation: "query", responseSchema: ArtistFollowersResponseSchema, successStatus: 200, errorStatuses: [400, 401, 500, 503] },
  { method: "GET", path: "/v1/recommendation/notifications", service: "recommendation", summary: "A recipient's in-app notifications (artist or buyer), newest first", auth: "internal", requestSchema: NotificationRecipientSchema, requestLocation: "query", responseSchema: NotificationListResponseSchema, successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/recommendation/notifications/read", service: "recommendation", summary: "Mark one (id) or all of a recipient's notifications as read", auth: "internal", requestSchema: NotificationReadRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/recommendation/notifications/artwork-published", service: "recommendation", summary: "Notify every follower of an artist that a new artwork was published", auth: "internal", requestSchema: ArtworkPublishedNotifyRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401] },

  // verification
  { method: "POST", path: "/v1/verification/artworks/{id}/review", service: "verification", summary: "Record a verification decision for an artwork", auth: "internal", requestSchema: ArtworkVerificationReviewRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "POST", path: "/v1/verification/artists/{id}/review", service: "verification", summary: "Record a verification decision for an artist", auth: "internal", requestSchema: ArtistVerificationReviewRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },

  // room-preview
  { method: "GET", path: "/v1/room-preview/rooms", service: "room-preview", summary: "List static presets, or the buyer's saved rooms if buyerId is given", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/room-preview/rooms", service: "room-preview", summary: "Persist a buyer-owned room", auth: "internal", requestSchema: CreateBuyerRoomRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/room-preview/rooms/{id}/placements", service: "room-preview", summary: "List placements in a room", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/room-preview/rooms/{id}/placements", service: "room-preview", summary: "Persist an artwork placement in a room", auth: "internal", requestSchema: CreatePlacementRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401, 404] },
  { method: "DELETE", path: "/v1/room-preview/rooms/{id}/placements/{placementId}", service: "room-preview", summary: "Remove a placement (buyer-owned only)", auth: "internal", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "GET", path: "/v1/room-preview/explore", service: "room-preview", summary: "Explore-more status and latest published exhibition for a batch of artworks", auth: "internal", requestSchema: ExploreQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/room-preview/explore/featured", service: "room-preview", summary: "Artwork ids that hang in at least one published exhibition", auth: "internal", responseSchema: ExploreFeaturedResponseSchema, successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/room-preview/exhibitions", service: "room-preview", summary: "List exhibitions, optionally filtered by creatorId, status, or slug", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/room-preview/exhibitions", service: "room-preview", summary: "Create a draft exhibition owned by an artist or admin", auth: "internal", requestSchema: CreateExhibitionRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401, 409] },
  { method: "GET", path: "/v1/room-preview/exhibitions/{id}", service: "room-preview", summary: "Get one exhibition by id", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "PATCH", path: "/v1/room-preview/exhibitions/{id}", service: "room-preview", summary: "Update an exhibition (owner artist, or any admin)", auth: "internal", requestSchema: UpdateExhibitionRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403, 404, 409] },
  { method: "DELETE", path: "/v1/room-preview/exhibitions/{id}", service: "room-preview", summary: "Delete an exhibition (owner artist, or any admin)", auth: "internal", successStatus: 200, errorStatuses: [400, 401, 403, 404] },
  { method: "GET", path: "/v1/room-preview/exhibitions/{id}/events", service: "room-preview", summary: "Stream committed exhibition changes as server-sent events", auth: "internal", successStatus: 200, errorStatuses: [401, 500] },
  { method: "GET", path: "/v1/room-preview/exhibitions/{id}/placements", service: "room-preview", summary: "List an exhibition's artwork placements", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "POST", path: "/v1/room-preview/exhibitions/{id}/placements", service: "room-preview", summary: "Add an artwork placement (artist may only use their own artworks)", auth: "internal", requestSchema: CreateExhibitionPlacementRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401, 403, 404] },
  { method: "PATCH", path: "/v1/room-preview/exhibitions/{id}/placements/{placementId}", service: "room-preview", summary: "Update a placement's transform", auth: "internal", requestSchema: UpdateExhibitionPlacementRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403, 404] },
  { method: "DELETE", path: "/v1/room-preview/exhibitions/{id}/placements/{placementId}", service: "room-preview", summary: "Remove a placement", auth: "internal", successStatus: 200, errorStatuses: [400, 401, 403, 404] },

  // admin
  { method: "POST", path: "/v1/room-preview/exhibitions/{id}/contributions", service: "room-preview", summary: "Place, replace, withdraw or remove a public contribution; requesterId and requesterRole are internal query parameters", auth: "internal", requestSchema: ExhibitionContributionRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403, 404, 409] },
  { method: "GET", path: "/v1/admin/verification-queue", service: "admin", summary: "List artists/artworks pending verification", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/admin/stats", service: "admin", summary: "Aggregate operational stats across services", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/admin/site-banner", service: "admin", summary: "The storefront announcement bar text and whether it is enabled", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "GET", path: "/v1/admin/complaints", service: "admin", summary: "List complaints", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/admin/complaints", service: "admin", summary: "File a complaint against an order or a reported artwork", auth: "internal", requestSchema: CreateComplaintRequestSchema, requestLocation: "body", successStatus: 201, errorStatuses: [400, 401] },
  { method: "POST", path: "/v1/admin/complaints/{id}/resolve", service: "admin", summary: "Resolve or reject a complaint", auth: "internal", requestSchema: ResolveComplaintRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 404] },
  { method: "GET", path: "/v1/admin/orders", service: "admin", summary: "List every order platform-wide with shipment detail, paginated", auth: "internal", requestSchema: AdminOrdersQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/admin/users", service: "admin", summary: "Customers or artists with search, status and registration-date filters and key figures, paginated", auth: "internal", requestSchema: AdminUserListQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/admin/users/{id}", service: "admin", summary: "One account: profile, suspension history, orders, complaints and (artists) artworks and earnings", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "POST", path: "/v1/admin/users/{id}/suspend", service: "admin", summary: "Suspend an account with a reason (admin)", auth: "internal", requestSchema: SuspendUserRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403, 404] },
  { method: "POST", path: "/v1/admin/users/{id}/reactivate", service: "admin", summary: "Lift a suspension (admin)", auth: "internal", requestSchema: ReactivateUserRequestSchema, requestLocation: "body", successStatus: 200, errorStatuses: [400, 401, 403, 404] },
  { method: "GET", path: "/v1/admin/artworks", service: "admin", summary: "List every artwork platform-wide, optionally filtered by verification status, paginated", auth: "internal", requestSchema: AdminArtworksQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/admin/artworks/{id}", service: "admin", summary: "Get one artwork by id, any verification status (the admin detail view)", auth: "internal", successStatus: 200, errorStatuses: [401, 404] },
  { method: "GET", path: "/v1/admin/artists", service: "admin", summary: "List every artist profile, optionally filtered by verification status", auth: "internal", requestSchema: AdminArtistsQuerySchema, requestLocation: "query", successStatus: 200, errorStatuses: [400, 401] },
  { method: "GET", path: "/v1/admin/notifications", service: "admin", summary: "List the admin notification feed, newest first", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/admin/notifications/read-all", service: "admin", summary: "Mark every unread admin notification as read", auth: "internal", successStatus: 200, errorStatuses: [401] },
  { method: "POST", path: "/v1/admin/notifications/{id}/read", service: "admin", summary: "Mark one admin notification as read", auth: "internal", successStatus: 200, errorStatuses: [401] },
];
