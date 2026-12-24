import type { ExhibitionDecorationKind } from "./v1.ts";

export type ArtworkOrientation = "portrait" | "landscape" | "square";
export type EditionType = "original" | "limited-edition";
export type VerificationStatus = "pending" | "verified" | "rejected";
export type Availability = "available" | "reserved" | "sold";
export type ShippingMethod = "calculated" | "flat_rate";
export type CreationMethod = "human" | "ai_generated" | "ai_assisted";
export type AiDetectionStatus = "none" | "clean" | "detected" | "prompt_mismatch" | "disputed" | "confirmed_ai" | "cleared";

export interface Artwork {
  id: string;
  title: string;
  artistId: string;
  artist: string;
  price: number;
  currency: string;
  widthCm: number;
  heightCm: number;
  medium: string;
  style: string[];
  dominantColors: string[];
  editionType: EditionType;
  availability: Availability;
  verificationStatus: VerificationStatus;
  imageUrl: string;
  orientation: ArtworkOrientation;
  year: number;
  description?: string;
  coaUrl?: string;
  verificationNote?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  packageWeightGrams?: number;
  shippingMethod: ShippingMethod;
  flatRateAmount?: number;
  /** How the artist says the work was made; defaults to human for every existing artwork. */
  creationMethod?: CreationMethod;
  aiTool?: string;
  aiPrompt?: string;
  aiMetadataHit?: boolean;
  /** Detector probability (0-1) that the image is AI-generated; absent when not scanned. */
  aiScore?: number;
  aiModel?: string;
  /** How well the artist's prompt describes the image (0-1); absent unless a prompt was given. */
  aiPromptScore?: number;
  aiDetectionStatus?: AiDetectionStatus;
  /**
   * createdAt/updatedAt are set from the same `now()` in a single INSERT
   * (catalog-repository.ts's createPersistedArtwork), so they're identical
   * at creation — `createdAt === updatedAt` is how the admin queue tells a
   * first-time submission apart from a resubmission-after-edit (any PATCH
   * bumps updatedAt and resets verification_status to pending) without a
   * separate "reason" column.
   */
  createdAt: string;
  updatedAt: string;
  /**
   * Field-level diff from the artist's last edit, set by updatePersistedArtwork
   * and cleared once an admin reviews it (updatePersistedArtworkVerification) —
   * absent for a first-time submission (nothing to diff against yet).
   */
  pendingChanges?: { field: string; label: string; from: string; to: string }[];
  /** Present only on sale reads (`?pricing=effective`): `price` is then the sale price. */
  originalPrice?: number;
  discountPercent?: number;
}

export interface Artist {
  id: string;
  userId?: string;
  displayName: string;
  location: string;
  nationality: string;
  bio: string;
  verificationStatus: VerificationStatus;
  imageUrl: string;
  portfolioUrl?: string;
  verificationNote?: string;
  /** What the artist wrote when sending a rejected profile back; cleared by the next review. */
  resubmissionMessage?: string;
  resubmittedAt?: string;
  /** Set (true) while the owner's account is suspended: the work is hidden from public listings. */
  suspended?: boolean;
  reviewedBy?: string;
  reviewedAt?: string;
  originPostalCode?: string;
  originCountry?: string;
  originPhone?: string;
  originEmail?: string;
  originState?: string;
}

export interface Collection { id: string; slug: string; title: string; description: string; imageUrl: string; artworkCount: number; }
export interface RoomPreset { id: string; name: string; imageUrl: string; }
export interface BuyerRoom {
  id: string; buyerId: string; name: string; roomType: string; wallColor?: string; imageUrl?: string; createdAt: string;
}
export interface Placement {
  id: string; roomId: string; artworkId: string; scale: number; positionX: number; positionY: number; rotation: number; createdAt: string;
}

/**
 * 3D exhibition domain (distinct from the 2D room-preview Placement above,
 * which keeps its existing semantics untouched — see 3D Exhibition
 * Implementation Plan §11). An artwork is referenced by id, not copied, so
 * the same artwork can appear in multiple exhibitions.
 */
export type ExhibitionCreatorType = "artist" | "admin";
export type ExhibitionStatus = "draft" | "artists" | "published" | "archived";

/**
 * A single wall segment in an Artsteps-style custom floor plan.
 * Stored as JSONB in room_preview.exhibitions.wall_segments.
 * When wallSegments is present on an Exhibition, the renderer uses these
 * instead of the fixed 4-wall box derived from roomWidth/roomDepth.
 */
export interface SceneWall {
  id: string;
  /** Start point in metres (origin-centred; +X right, +Z forward). */
  start: [number, number];
  /** End point in metres. */
  end: [number, number];
  height: number;
  thickness: number;
  wallpaper?: string | null;
}

export interface ExhibitionSceneLevel {
  id: string;
  name: string;
  elevation: number;
  floor: {
    width: number;
    depth: number;
  };
}

export interface ExhibitionSceneWall extends SceneWall {
  levelId: string;
}

export type ExhibitionSurfaceMaterial = "matte" | "satin" | "polished";

export interface ExhibitionSceneLight {
  id: string;
  levelId: string;
  type: "source";
  position: [number, number, number];
  /** Offset from the source to the spotlight target. */
  direction?: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
  /** Full spotlight cone angle in degrees. Omitted for the default beam. */
  beamWidth?: number;
}

/** A piece of furniture or ornament standing on a level's floor. */
export interface ExhibitionSceneDecoration {
  id: string;
  levelId: string;
  kind: ExhibitionDecorationKind;
  position: [number, number];
  /** Yaw in radians. */
  rotationY: number;
}

export interface ExhibitionSceneStyle {
  wallColor: string;
  floorColor: string;
  ceilingColor: string;
  environmentColor: string;
  lightColor: string;
  wallMaterial: ExhibitionSurfaceMaterial;
  floorMaterial: ExhibitionSurfaceMaterial;
  ceilingMaterial?: ExhibitionSurfaceMaterial;
  wallWallpaper?: string | null;
  floorWallpaper?: string | null;
  ceilingWallpaper?: string | null;
  ambientLightIntensity: number;
  directionalLightIntensity: number;
}

/** An uploaded image hung on a custom exhibition wall. */
export interface ExhibitionSceneImagePlacement {
  id: string;
  name: string;
  imageUrl: string;
  widthMeters: number;
  heightMeters: number;
  wallId: string;
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationX?: number;
  rotationY: number;
  rotationZ?: number;
}

export type ExhibitionDoorType = "single" | "double";

/** A wall-attached door placed at a distance along the wall segment. */
export interface ExhibitionSceneDoor {
  id: string;
  levelId: string;
  wallId: string;
  type: ExhibitionDoorType;
  /** Distance in metres from the wall start point to the door centre. */
  along: number;
}

export type ExhibitionSceneWindowType = "center" | "top" | "panoramic";

/** A manually placed window opening on an exhibition wall. */
export interface ExhibitionSceneWindow {
  id: string;
  levelId: string;
  wallId: string;
  type: ExhibitionSceneWindowType;
  along: number;
}

export type ExhibitionSceneStairType = "straight" | "l-left" | "l-right" | "u-left" | "u-right";

/** A stair model placed on an exhibition level. */
export interface ExhibitionSceneStair {
  id: string;
  levelId: string;
  type: ExhibitionSceneStairType;
  position: [number, number];
  rotationY?: number;
  /** Optional destination level. Absent means a legacy decorative stair; yaw remains radians. */
  toLevelId?: string;
}

export interface ExhibitionSceneGuidedPoint {
  id: string;
  title: string;
  description?: string;
  order: number;
  visitDurationSeconds: number;
  /** Floor position in metres; null means the point still needs placement. */
  position: [number, number] | null;
  /** Camera pitch (X), yaw (Y), and roll (Z), in radians. */
  /** Camera height in metres above the level floor; defaults to 1.6. */
  cameraHeight?: number;
  cameraPitch?: number;
  cameraYaw?: number;
  cameraRoll?: number;
  audioUrl?: string;
}

export interface ExhibitionViewerSpawn extends Pick<ExhibitionSceneGuidedPoint, "cameraHeight" | "cameraPitch" | "cameraYaw" | "cameraRoll"> {
  levelId: string;
  position: [number, number];
}

export interface ExhibitionSceneGuidedPath {
  id: string;
  title: string;
  levelId: string;
  visible: boolean;
  points: ExhibitionSceneGuidedPoint[];
}

/** Versioned scene document used by the Exhibition Editor. */
export interface ExhibitionSceneDocument {
  version: 1;
  builtinArtworks?: boolean;
  activeLevelId: string;
  levels: ExhibitionSceneLevel[];
  walls: ExhibitionSceneWall[];
  doors?: ExhibitionSceneDoor[];
  windows?: ExhibitionSceneWindow[];
  stairs?: ExhibitionSceneStair[];
  style?: ExhibitionSceneStyle;
  imagePlacements?: ExhibitionSceneImagePlacement[];
  lights?: ExhibitionSceneLight[];
  decorations?: ExhibitionSceneDecoration[];
  guidedPaths?: ExhibitionSceneGuidedPath[];
  viewerSpawn?: ExhibitionViewerSpawn;
}

export interface ExhibitionRoomTemplate {
  id: string;
  name: string;
  type: "procedural" | "model";
  modelUrl?: string;
  spawnPosition: [number, number, number];
  environmentUrl?: string;
}

export type ExhibitionType = "individual" | "public" | "private";

/** One artist's seat in a private group exhibition. */
export interface ExhibitionMember {
  artistId: string;
  displayName?: string;
  status: "invited" | "accepted" | "declined" | "removed" | "left";
  invitedAt: string;
  respondedAt?: string;
}

export interface Exhibition {
  /** Track played on this exhibition's page; none = the homepage track. */
  musicTrackId?: string;
  type?: ExhibitionType;
  /** "ai" rooms hang only AI-labelled works and "regular" rooms none; defaults to regular. */
  contentKind?: "regular" | "ai";
  /** Who fills an AI room: the system (auto), artists on an open call, or its owner by hand (manual). */
  fillMode?: "manual" | "open_call" | "auto";
  themeStyle?: string;
  totalSlots?: number;
  usedSlots?: number;
  firstPublishedAt?: string;
  id: string;
  title: string;
  slug: string;
  description?: string;
  creatorType: ExhibitionCreatorType;
  creatorId: string;
  roomTemplateId: string;
  /** Overrides the template's fixed 10x10 footprint when set (6-10m each). */
  roomWidth?: number;
  roomDepth?: number;
  /** Overrides the template's wall color when set; floor/ceiling/trim stay from the template. */
  wallColor?: string;
  /** Custom Artsteps-style wall segments. When present, overrides the fixed 4-wall box. */
  wallSegments?: SceneWall[];
  /** Versioned scene document used by the Exhibition Editor. */
  scene?: ExhibitionSceneDocument;
  status: ExhibitionStatus;
  featured: boolean;
  /** Read-model enrichment computed by room-preview-service, not stored. */
  artworkCount: number;
  /** First placement's artwork id (by order, then creation) for card/landing previews. */
  previewArtworkId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExhibitionPlacement {
  contributorId?: string;
  id: string;
  exhibitionId: string;
  artworkId: string;
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  scale: number;
  wallId?: string;
  frameStyle?: string;
  order?: number;
  createdAt: string;
  updatedAt: string;
}

export type DiscoveryView = "catalog" | "room";
export type UserRole = "buyer" | "artist" | "admin";

/**
 * Account profile synchronized from a verified Supabase identity.
 * `password` exists only because the legacy demo auth path used it; new
 * consumers must treat this shape as a profile, never as credentials.
 */
export interface AccountProfile {
  id: string; fullName: string; email: string; phone?: string;
  role: UserRole; createdAt: string; artistId?: string;
  /** Set only on a suspended account, and only where the caller opted in (`/api/account/me`); everywhere else a suspended user is simply signed out. */
  suspension?: { reason: string };
}

export type OrderStatus = "pending" | "confirmed" | "paid" | "shipped" | "completed" | "cancelled";
/** A shipped order the buyer has not confirmed completes by itself after this many hours; a return may be asked for this many days after it completed. */
export const ORDER_AUTO_COMPLETE_HOURS = 48;
export const RETURN_WINDOW_DAYS = 7;
/** requested = waiting for an admin; approved/rejected = the admin's decision (the refund itself is done in Stripe). */
export type ReturnStatus = "requested" | "approved" | "rejected";
export interface Order {
  id: string; buyerId: string; artworkId: string; editionType: EditionType;
  totalAmount: number; currency: string; status: OrderStatus; createdAt: string;
  /** When the artist shipped it (set once), when it completed, and where a return request stands; each absent until it applies. */
  shippedAt?: string; completedAt?: string; returnStatus?: ReturnStatus;
  /** When a shipped order completes by itself, by the server's own setting (absent once it is not shipped, or while a return is waiting or approved). */
  autoCompletesAt?: string;
  /** The buyer's own review of this order, on their order list only; absent until they leave one. */
  review?: { rating: number; comment?: string };
  shippingAddress: { fullName: string; address: string; city: string; phone: string; postalCode?: string; country?: string; state?: string };
}
export type PaymentMethod = "card" | "wallet" | "cod" | "momo" | "bank_transfer";
export type PaymentStatus = "pending" | "success" | "failed" | "refunded";
export interface Payment { id: string; orderId: string; amount: number; method: PaymentMethod; status: PaymentStatus; }
export type ShipmentStatus = "packing" | "in_transit" | "delivered" | "incident";
export interface Shipment { id: string; orderId: string; carrier?: string; trackingNumber?: string; status: ShipmentStatus; trackingUrl?: string; labelUrl?: string; }
export interface ShipmentTrackingEvent { status: string; statusDetails: string; statusDate: string; location?: { city?: string; state?: string; country?: string }; }
export interface ShipmentTracking { status: string; statusDetails: string; eta?: string; history: ShipmentTrackingEvent[]; }
export interface Review { id: string; orderId: string; buyerId: string; rating: number; comment?: string; }
export interface Follow { id: string; buyerId: string; artistId: string; }
export interface SavedArtwork { id: string; buyerId: string; artworkId: string; }

/**
 * Audience metric (§4.7 of the defect audit): reconstructed from an
 * append-only follow_events ledger, not the live recommendation.follows
 * table (which loses history on unfollow — see follow_events for why).
 */
export interface ArtistAudience {
  artistId: string;
  periodDays: number;
  totalFollowers: number;
  followersPreviousPeriod: number;
  growth: number;
}

export interface ArtworkSaveCount { artworkId: string; saves: number; }
export interface ArtworkViewCount { artworkId: string; views: number; lastViewedAt?: string; }
export interface ArtistArtworkViews { artistId: string; from: string; to: string; items: ArtworkViewCount[]; totalViews: number; viewedArtworks: number; }

/**
 * Top-selling artwork (§4.7's Artwork performance metric). "Sold" is
 * gated on order status = completed — see getArtistTopSellingArtworks
 * in commerce-service for why (the strongest signal this system has of
 * a genuine, not-refunded-or-failed sale).
 */
export interface ArtworkSaleCount { artworkId: string; salesCount: number; revenue: number; lastSoldAt: string; }

/**
 * Admin overview chart data (§4.6 of the defect audit). `revenueTrend` is
 * "amount collected" (order_feed status paid/shipped) — there is no
 * completed/refunded status in admin.order_feed today (see
 * getOrderFeedTrend in admin-repository.ts for why), so this is not a
 * full order lifecycle view yet.
 */
export interface AdminStats {
  pendingArtists: number;
  pendingArtworks: number;
  openComplaints: number;
  totalOrders: number;
  /** Money collected: successful, unrefunded payments (one definition shared with the artist Received card). */
  revenue: number;
  paidOrders: number;
  /** Orders still inside their 13 minute checkout window. */
  awaitingPayment: number;
  /** `series` is the last 30 UTC days, `previousSeries` the 30 before; null when Commerce could not be reached. */
  revenueTrend: { period: "day"; from: string; to: string; timezone: "UTC"; currency: string; series: TrendPoint[]; previousSeries: TrendPoint[] } | null;
  orderStatusCounts: Record<string, number>;
  verificationStatusCounts: { artists: Record<string, number>; artworks: Record<string, number> };
  complaintStatusCounts: Record<string, number>;
  /** Orders created in each 30 day window: paid (see PAID_ORDER_SQL) and cancelled without a successful payment. */
  orderOutcomes: { current: { paid: number; cancelled: number }; previous: { paid: number; cancelled: number } } | null;
  /** Work waiting for an admin; `oldestAt` is when the oldest item entered the queue. */
  queues: { artworks: AdminQueue; artists: AdminQueue; complaints: AdminQueue } | null;
  topSellers: {
    currency: string;
    from: string;
    to: string;
    artists: { artistId: string; name: string; revenue: number; orders: number }[];
    artworks: { artworkId: string; title: string; artistName: string; revenue: number; orders: number }[];
  } | null;
}
export interface TrendPoint { period: string; amount: number; orders: number }
export interface AdminQueue { pending: number; oldestAt: string | null }
export type ComplaintStatus = "open" | "resolved" | "rejected";
/** "ai_flag_dispute" is an artist contesting the system's AI label on their own work; "return" is a buyer asking to send an order back; everything else is a "report". */
export type ComplaintKind = "report" | "ai_flag_dispute" | "return";
export interface Complaint { id: string; orderId?: string; artworkId?: string; reporterId: string; reason: string; status: ComplaintStatus; resolutionNote?: string; kind?: ComplaintKind; aiScore?: number; aiModel?: string; }

/**
 * Admin's notification feed (§ notification gap fix): individual,
 * timestamped, readable/unreadable rows — admin.notifications — populated
 * by admin-service's event consumer (ArtworkPublished, ArtworkResubmitted)
 * plus a same-request insert when it creates its own complaint row. Not an
 * aggregate count; this is the row-level feed behind the header bell.
 */
export interface AdminNotification {
  id: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  readAt?: string;
  createdAt: string;
}

/**
 * Commerce's per-artist earnings aggregate (§4.7 of the defect audit).
 * No platform commission is modeled anywhere in this system yet, so
 * `received`/`pendingPayment`/`refunded`/trend `net` are gross buyer-paid
 * amounts, not a post-fee payout — there is also no real settlement/payout
 * integration (e.g. Stripe Connect transfers) behind "received": it means
 * "payment succeeded and not refunded," not "money has left Stripe's
 * account." Both are honest read-outs of what this system can actually
 * prove today, not a substitute for an actual payout ledger.
 */
export interface ArtistEarnings {
  artistId: string;
  currency: string;
  period: "day" | "week" | "month";
  from: string;
  to: string;
  received: number;
  pendingPayment: number;
  refunded: number;
  orderCounts: { processing: number; shipped: number; completed: number; cancelled: number; refunded: number };
  trend: { period: string; net: number }[];
}

export interface ShippingQuoteItem {
  artworkId: string;
  amount: number;
  currency: string;
  method: ShippingMethod;
}
export interface ShippingQuote {
  items: ShippingQuoteItem[];
  totalAmount: number;
  currency: string;
}

export const SERVICE_NAMES = [
  "account", "catalog-discovery", "artist-artwork", "commerce",
  "recommendation", "verification", "room-preview", "admin",
] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];

export interface ServiceDefinition { name: ServiceName; version: "v1"; owns: readonly string[]; }
export interface ServiceHealth { service: ServiceName; version: "v1"; status: "ok"; timestamp: string; }
export interface DomainEvent<TPayload = unknown> {
  id: string; type: string; version: "v1"; occurredAt: string;
  correlationId: string; source: ServiceName; payload: TPayload;
}
export interface ApiError { code: string; message: string; correlationId: string; }
export * from "./v1.ts";
export * from "./ai-detection.ts";
export * from "./artwork-styles.ts";
export * from "./artwork-moods.ts";
export * from "./ai-exhibition.ts";
export * from "./pricing.ts";
export * from "./music.ts";
export * from "./ranges.ts";
export * from "./countries.ts";
export * from "./exhibition-spawn.ts";
export * from "./explore.ts";

export * from "./gallery-artwork-slots.ts";
export * from "./new-premade-gallery-models.ts";
export * from "./group-exhibition-slots.ts";

export * from "./exhibition-stairs.ts";

export * from "./exhibition-lifecycle.ts";
export * from "./private-group.ts";

export * from "./contribution-wall-placement.ts";
