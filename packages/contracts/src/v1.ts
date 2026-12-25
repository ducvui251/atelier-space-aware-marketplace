import { COUNTRY_CODES } from "./countries.ts";
import { z, type ZodType } from "zod";
import { GALLERY_ARTWORK_SLOTS } from "./gallery-artwork-slots.ts";

// --- Request validation helper -------------------------------------------
// Boundary schemas replace ad hoc `typeof body?.x === "string"` checks in
// every service route handler (MICROSERVICE_100_PLAN.md Phase 3). Route
// handlers call `parseBody(Schema, body)` and, on failure, pass the result
// straight into `writeServiceError` from @atelier/config/http.

export interface ParsedRequestOk<T> { success: true; data: T; }
export interface ParsedRequestError { success: false; code: "VALIDATION_ERROR"; message: string; field?: string; }
export type ParsedRequest<T> = ParsedRequestOk<T> | ParsedRequestError;

export const MAX_EXHIBITION_LEVELS = 6;
export const EXHIBITION_DECORATION_KINDS = [
  "angel",
  "bench",
  "floor-lamp",
  "monstera",
  "david-statue",
  "youth-statue",
  "venus-statue",
  "knot-sculpture",
  "arch-sculpture",
  "loop-sculpture",
  "slat-bench",
  "narrow-bench",
  "curved-bench",
  "oak-bench",
  "round-table",
  "plinth",
  "bare-tree",
  "tall-fern",
  "leafy-bush",
  "planter-bowl",
  "white-vase",
  "water-fountain",
  "partition-wall",
  "double-doors",
  "glass-door",
  "wooden-door",
  "round-window-door",
  "window-frame",
  "blue-curtain",
  "radiator",
] as const;
export type ExhibitionDecorationKind = (typeof EXHIBITION_DECORATION_KINDS)[number];
export const MAX_EXHIBITION_DECORATIONS = 32;
export const DEFAULT_GUIDED_CAMERA_HEIGHT = 1.6;
export const MIN_GUIDED_CAMERA_HEIGHT = 0;
export const MAX_GUIDED_CAMERA_HEIGHT = 20;

export function parseBody<T>(schema: ZodType<T>, body: unknown): ParsedRequest<T> {
  const result = schema.safeParse(body);
  if (result.success) return { success: true, data: result.data };
  const issue = result.error.issues[0];
  const field = issue?.path?.length ? issue.path.join(".") : undefined;
  return { success: false, code: "VALIDATION_ERROR", message: issue?.message ?? "Invalid request body", field };
}

// --- Catalog & Discovery: collections (G-17) --------------------------------
// Response contract, not a request schema — GET /v1/catalog/collections
// takes no input. Validated at the route boundary so a shape drift between
// the repository and the documented contract fails loudly instead of
// silently shipping wrong data to the Gateway (MICROSERVICE_100_PLAN.md
// Phase 1, G-17: "executable response contract").

export const CollectionSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string(),
  imageUrl: z.string().trim().min(1),
  artworkCount: z.number().int().nonnegative(),
});

export const CollectionsListResponseSchema = z.object({
  items: z.array(CollectionSchema),
  total: z.number().int().nonnegative(),
});

export const ArtworkSearchQuerySchema = z.object({
  q: z.string().trim().optional(),
  style: z.string().trim().optional(),
  color: z.string().trim().optional(),
  orientation: z.string().trim().optional(),
  edition: z.string().trim().optional(),
  availability: z.string().trim().optional(),
  // Comma-separated alternatives (see catalog-discovery ArtworkSearchFilters): size = small|medium|large|xl, priceRanges = "min-max,min-".
  size: z.string().trim().optional(),
  priceRanges: z.string().trim().optional(),
  minPrice: z.coerce.number().finite().nonnegative().optional(),
  maxPrice: z.coerce.number().finite().nonnegative().optional(),
  // Both left optional (no default): a caller that omits them gets the full
  // matched list, same as before pagination existed — e.g. the /artworks
  // page's unfiltered fetch that backs its filter dropdown option lists
  // needs every artwork, not one page of them.
  page: z.coerce.number().int().min(1).max(10_000).optional(),
  limit: z.coerce.number().int().min(1).max(60).optional(),
  exploreFirst: z.enum(["true"]).optional(),
  // Only artworks that hang in a published exhibition (the ones with "Explore more").
  inExhibition: z.enum(["true"]).optional(),
  // "human" = Original works, "ai" = Made with AI (see isMadeWithAi); omitted = both.
  kind: z.enum(["human", "ai"]).optional(),
  // A mood slug (see artwork-moods.ts): only works with that mood, closest match first.
  mood: z.string().trim().optional(),
});

// Checkout and shipping quote ask for just the cart's artworks instead of the whole
// catalogue. Empty segments are ignored; at most 100 ids per request.
// The full-list read can be narrowed instead of pulling the whole catalogue: the home page wants a handful of
// available works and the detail page a few that share a style. Omitted = everything, as before.
export const ArtworkListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  availability: z.enum(["available", "reserved", "sold"]).optional(),
  style: z.string().transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)).optional(),
});

export const SimilarArtworksQuerySchema = z.object({
  artworkId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(12).default(3),
});

export const ArtworkIdsQuerySchema = z.object({
  ids: z.string().min(1).transform((v) => v.split(",").filter(Boolean)).pipe(z.array(z.string().uuid()).min(1).max(100)),
});
export type ArtworkIdsQuery = z.infer<typeof ArtworkIdsQuerySchema>;

/** How many exhibited ids one artist-listing filter request can carry (they travel in the query string). */
export const MAX_PLACED_IDS = 300;

export const ArtistArtworkListQuerySchema =ArtworkSearchQuerySchema.pick({ page: true, limit: true, q: true }).extend({
  artistId: z.string().uuid(),
  // The artist's own review-state filter (the listing shows every state to its owner).
  status: z.enum(["pending", "verified", "rejected"]).optional(),
  // "in" = only works that hang in a published exhibition, "out" = only works that do not. The set of exhibited ids comes
  // from the gateway (exhibitions live in another service), never from the browser: it is at most MAX_PLACED_IDS long.
  placement: z.enum(["in", "out"]).optional(),
  ai: z.enum(["yes"]).optional(),
  placedIds: z.string().transform((v) => v.split(",").filter(Boolean)).pipe(z.array(z.string().uuid()).max(MAX_PLACED_IDS)).optional(),
});

const hasLetter = /\p{L}/u;
/** 8 to 15 digits, written with the usual +, spaces, dots, dashes or brackets. */
const isPhone = (value: string) => /^\+?[\d\s().-]+$/.test(value) && /^\d{8,15}$/.test(value.replace(/\D/g, ""));

/** What a delivery address must look like, wherever it is typed: the address book, checkout, an admin's correction. */
export const ShippingAddressSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the recipient's full name").max(120).regex(hasLetter, "Enter the recipient's full name"),
  address: z.string().trim().min(4, "Enter the street and house number").max(300),
  city: z.string().trim().min(2, "Enter the city").max(120).regex(hasLetter, "Enter the city"),
  phone: z.string().trim().min(1, "Required").max(40).refine(isPhone, "Use a phone number with 8 to 15 digits"),
  // postalCode and country are what a real carrier-rate call (Shippo) needs, paired with the artist's origin.
  postalCode: z.string().trim().min(1, "Required").max(30).regex(/^[A-Za-z0-9][A-Za-z0-9 -]{1,8}[A-Za-z0-9]$/, "Use 3 to 10 letters or digits"),
  country: z.string().trim().toUpperCase().refine((code) => COUNTRY_CODES.includes(code), "Choose a country"),
  // Optional (most countries don't use one), but Shippo refuses to purchase a real US label without it (see originState).
  state: z.string().trim().max(120).optional(),
});

// The Gateway boundary (what the browser submits) and the internal-service
// boundary (what commerce-service requires) are different contracts: the
// browser never supplies buyerId — it's derived from the caller's validated
// session — while the internal call must carry it explicitly. Keeping one
// schema for both let a stale `buyerId`-less body slip past the Gateway's
// own validation once the internal schema grew a required buyerId field, so
// the client-facing shape is now its own schema and the internal one extends
// it (MICROSERVICE_100_PLAN.md Phase 4 / G-19-adjacent boundary hygiene).
export const CheckoutClientRequestSchema = z.object({
  shippingAddress: ShippingAddressSchema,
  method: z.enum(["card", "wallet", "cod", "momo", "bank_transfer"]).default("card"),
});

export const CheckoutRequestSchema = CheckoutClientRequestSchema.extend({
  buyerId: z.string().uuid(),
});

export const CheckoutConfirmRequestSchema = z.object({
  sessionId: z.string().trim().min(1),
});

export const CheckoutCancelRequestSchema = z.object({
  sessionId: z.string().trim().min(1),
  buyerId: z.string().uuid(),
});

// Buyer-facing preview of the exact fee checkout will charge — both read
// from the same calculateShippingRate() (see commerce-service/src/domain/
// shipping-rate.ts) so the quote never drifts from what actually gets billed.
export const ShippingQuoteRequestSchema = z.object({
  artworkIds: z.array(z.string().uuid()).min(1),
  buyerPostalCode: z.string().trim().min(1),
  // Required for a real Shippo rate lookup; the placeholder formula ignores
  // it and only uses buyerPostalCode.
  buyerCountry: z.string().trim().length(2, "Use a 2-letter country code, e.g. US").toUpperCase(),
});

// --- Account ---------------------------------------------------------------

export const SignupRequestSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(8),
  fullName: z.string().trim().min(1),
  role: z.enum(["buyer", "artist"]).default("buyer"),
});

/** The current password is taken as typed: accounts made before the 8-character rule can have shorter ones. */
// 72: the most bytes the password hash takes into account, and Supabase refuses longer ones; 254: the longest e-mail address.
const NewPasswordSchema = z.string().min(8, "New password must be at least 8 characters").max(72, "New password must be at most 72 characters");

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password").max(128, "That password is too long"),
    newPassword: NewPasswordSchema,
  })
  .refine((value) => value.newPassword !== value.currentPassword, { path: ["newPassword"], message: "New password must be different from the current one" });

export const ForgotPasswordRequestSchema = z.object({ email: z.string().trim().toLowerCase().max(254, "Enter a valid email address").email("Enter a valid email address") });

/** The code is the one-time number Supabase e-mails (6 digits by default; its settings allow up to 10). */
export const ResetPasswordRequestSchema = z.object({
  email: z.string().trim().toLowerCase().max(254, "Enter a valid email address").email("Enter a valid email address"),
  // pasted as "123 456" or "123-456" is the same code
  code: z.string().transform((value) => value.replace(/[\s-]/g, "")).pipe(z.string().regex(/^\d{6,10}$/, "Enter the numeric code from the email")),
  newPassword: NewPasswordSchema,
});

export const AccountSyncRequestSchema = z.object({
  authUserId: z.string().uuid(),
  email: z.string().email(),
  fullName: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  // Only honored on first insert (see syncAuthUser) — never lets a repeat
  // sync call change an existing account's role.
  role: z.enum(["buyer", "artist"]).optional(),
});

export const AccountUpdateRequestSchema = z.object({
  fullName: z.string().trim().min(1),
  phone: z.string().trim().optional(),
});

// A customer's saved delivery address (picked at checkout). Phone and the contact e-mail are the recipient's, not the login.
export const MAX_ADDRESSES = 10;

export const AddressInputSchema = ShippingAddressSchema.extend({
  label: z.string().trim().max(40).optional(),
  contactEmail: z.string().trim().max(200).email("Enter a valid e-mail address").optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

export const AddressUpdateSchema = AddressInputSchema.partial().refine((value) => Object.keys(value).length > 0, "At least one field is required");

export const AddressSchema = AddressInputSchema.omit({ isDefault: true }).extend({ id: z.string().uuid(), isDefault: z.boolean() });

// A line for the admin's notification bell, posted by the service where it happened (internal, best effort).
export const AdminNotificationCreateSchema = z.object({
  type: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().max(300).optional(),
  // An in-site path only: never an external address.
  link: z.string().trim().max(200).regex(/^\/(?![\/\\])/, "link must be a path on this site").optional(),
});

// The admin lock/unlock flow mirrors an account's suspension onto the artist profile (hides the work from public listings).
export const ArtistSuspensionRequestSchema = z.object({
  suspended: z.boolean(),
});

// A rejected artist sends the profile back for review with a message to the admin.
export const ArtistResubmitRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

export const ArtistProfileUpdateRequestSchema = z.object({
  displayName: z.string().trim().min(1).optional(),
  bio: z.string().trim().optional(),
  portfolioUrl: z.string().trim().url().optional().or(z.literal("")),
  imageUrl: z.string().trim().url().optional(),
  // Where the artist ships from — the location identifiers calculated
  // shipping needs (see shippingMethodEnum above). country is ISO
  // 3166-1 alpha-2 (e.g. "US", "VN", "FR") -- required for a real
  // carrier-rate API call (Shippo), optional for the placeholder formula.
  originPostalCode: z.string().trim().optional(),
  originCountry: z.string().trim().length(2, "Use a 2-letter country code, e.g. US").toUpperCase().optional(),
  // Required by at least USPS to purchase a real label (not just quote a
  // rate) via Shippo — without these, label purchase silently falls back
  // to the simulated waybill every time.
  originPhone: z.string().trim().optional(),
  originEmail: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  // Confirmed live: Shippo will quote a rate without this but refuses to
  // purchase a label ("complete address information" required) for at
  // least US addresses. Optional since most countries have no concept of
  // state/province the way US/CA/AU do.
  originState: z.string().trim().optional(),
});

// --- Artist & Artwork --------------------------------------------------------

export const EnsureArtistProfileRequestSchema = z.object({
  displayName: z.string().trim().min(1),
});

const orientationEnum = z.enum(["portrait", "landscape", "square"]);
const editionTypeEnum = z.enum(["original", "limited-edition"]);
const availabilityEnum = z.enum(["available", "reserved", "sold"]);
const verificationDecisionEnum = z.enum(["verified", "rejected"]);
// Etsy-style per-listing choice: "flat_rate" is a fixed amount the artist
// sets themselves; "calculated" looks up a real carrier rate from
// packageWeightGrams + both parties' postal codes (rate lookup itself is a
// later phase — this is just the data model/UX choice).
const shippingMethodEnum = z.enum(["calculated", "flat_rate"]);

const creationMethodEnum = z.enum(["human", "ai_generated", "ai_assisted"]);
const aiDetectionStatusEnum = z.enum(["none", "clean", "detected", "prompt_mismatch", "disputed", "confirmed_ai", "cleared"]);

/**
 * Provenance the artist declares. The detector fields (`aiMetadataHit`, `aiScore`, `aiModel`,
 * `aiPromptScore`) are NOT trusted from a browser: the Gateway overwrites them from the signed
 * upload token before the request reaches this service (see ai-detection-token.ts).
 */
export const ArtworkProvenanceFields = {
  creationMethod: creationMethodEnum.default("human"),
  aiTool: z.string().trim().max(100).optional(),
  aiPrompt: z.string().trim().max(4000).optional(),
  aiMetadataHit: z.boolean().optional(),
  aiScore: z.number().min(0).max(1).optional(),
  aiModel: z.string().trim().max(100).optional(),
  aiPromptScore: z.number().min(0).max(1).optional(),
  /** Perceptual hash of the image as a signed 64-bit decimal string; set from the signed upload token, like the detector fields. */
  phash: z.string().regex(/^-?\d{1,19}$/).optional(),
};

/** Plain object so internal importers can `.extend()` it; routes validate with ArtworkCreateRequestSchema below. */
export const ArtworkCreateObjectSchema = z.object({
  artistId: z.string().uuid(),
  title: z.string().trim().min(1),
  medium: z.string().trim().min(1),
  imageUrl: z.string().trim().min(1),
  // AI-generated works are display-only and carry no price; every other work still needs a positive one (checked below).
  price: z.coerce.number().nonnegative(),
  widthCm: z.coerce.number().positive(),
  heightCm: z.coerce.number().positive(),
  description: z.string().trim().optional(),
  year: z.coerce.number().int().default(() => new Date().getFullYear()),
  currency: z.string().trim().min(1).default("USD"),
  editionType: editionTypeEnum.default("original"),
  orientation: orientationEnum.default("portrait"),
  dominantColors: z.array(z.string()).default([]),
  style: z.array(z.string()).default([]),
  packageWeightGrams: z.coerce.number().positive().optional(),
  shippingMethod: shippingMethodEnum.default("calculated"),
  flatRateAmount: z.coerce.number().nonnegative().optional(),
  ...ArtworkProvenanceFields,
});

export const ArtworkCreateRequestSchema = ArtworkCreateObjectSchema.superRefine((value, context) => {
  if (value.creationMethod === "ai_generated") {
    if (!value.aiPrompt?.trim()) context.addIssue({ code: "custom", path: ["aiPrompt"], message: "Tell us the prompt you used" });
    if (!value.aiTool?.trim()) context.addIssue({ code: "custom", path: ["aiTool"], message: "Tell us which AI tool made this image" });
  } else if (!(value.price > 0)) {
    context.addIssue({ code: "custom", path: ["price"], message: "Price must be greater than 0" });
  }
});

/** Curated demo imports are internal-only; historical creators have no login ownership. */
export const FitzArtworkImportRequestSchema = ArtworkCreateObjectSchema.omit({ artistId: true }).extend({
  price: z.coerce.number().positive(),
  sourceKey: z.string().regex(/^fitzwilliam:[A-Za-z0-9.*-]{1,80}$/),
  title: z.string().trim().min(1).max(255),
  medium: z.string().trim().min(1).max(100),
  imageUrl: z.string().regex(/^\/img\/met-import\/fitz-[A-Za-z0-9-]+\.jpg$/),
  description: z.string().trim().min(1).max(20000),
  year: z.number().int().min(0).max(2100),
  currency: z.literal("USD"),
  shippingMethod: z.literal("flat_rate").default("flat_rate"),
  flatRateAmount: z.number().nonnegative().default(0),
  artist: z.object({
    sourceKey: z.string().regex(/^fitzwilliam:agent-[0-9]+$/),
    displayName: z.string().trim().min(1).max(255),
    bio: z.string().trim().min(1).max(10000),
    nationality: z.string().trim().max(100).default(""),
    imageUrl: z.string().regex(/^\/img\/met-import\/fitz-artist-[0-9]+\.jpg$/).or(z.literal("")).default(""),
  }).strict(),
}).strict();
export type FitzArtworkImportRequest = z.infer<typeof FitzArtworkImportRequestSchema>;

/** Additional premade galleries reuse curated imports without allowing login ownership. */
export const PremadeArtworkImportRequestSchema = FitzArtworkImportRequestSchema.extend({
  sourceKey: z.string().regex(/^(hallwyl|sbhs):slot-[0-9]{1,3}$/),
  imageUrl: z.string().regex(/^\/img\/met-import\/(hallwyl|sbhs)-slot-[0-9]{1,3}\.jpg$/),
  artist: FitzArtworkImportRequestSchema.shape.artist.extend({
    sourceKey: z.string().regex(/^(hallwyl|sbhs):artist-[a-z0-9-]{1,80}$/),
    imageUrl: z.literal("").default(""),
  }),
}).superRefine((input, context) => {
  const source = input.sourceKey.split(":")[0];
  const slot = input.sourceKey.split("slot-")[1];
  const template = source === "hallwyl" ? "the-picture-gallery" : "sbhs-art-gallery";
  if (slot !== String(Number(slot)) || !GALLERY_ARTWORK_SLOTS[template][Number(slot)]) {
    context.addIssue({ code: "custom", message: "Unknown gallery slot", path: ["sourceKey"] });
  }
  if (input.imageUrl !== `/img/met-import/${source}-slot-${slot}.jpg` || !input.artist.sourceKey.startsWith(`${source}:`)) {
    context.addIssue({ code: "custom", message: "Image and creator must belong to the artwork source", path: ["sourceKey"] });
  }
});
export type PremadeArtworkImportRequest = z.infer<typeof PremadeArtworkImportRequestSchema>;

export const ArtworkUpdateRequestSchema = z.object({
  title: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  medium: z.string().trim().min(1).optional(),
  price: z.coerce.number().positive().optional(),
  widthCm: z.coerce.number().positive().optional(),
  heightCm: z.coerce.number().positive().optional(),
  year: z.coerce.number().int().optional(),
  currency: z.string().trim().optional(),
  orientation: orientationEnum.optional(),
  dominantColors: z.array(z.string()).optional(),
  style: z.array(z.string()).optional(),
  imageUrl: z.string().trim().url().optional(),
  packageWeightGrams: z.coerce.number().positive().optional(),
  shippingMethod: shippingMethodEnum.optional(),
  flatRateAmount: z.coerce.number().nonnegative().optional(),
  ...ArtworkProvenanceFields,
  // An edit that does not mention the method must leave it alone, so no default here.
  creationMethod: creationMethodEnum.optional(),
});

/** An artist disputes a work the system labelled AI. */
export const ArtworkAiStatusRequestSchema = z.object({
  status: z.enum(["disputed", "confirmed_ai", "cleared", "clean"]),
  reviewerId: z.string().uuid().optional(),
});
export type ArtworkAiStatusRequest = z.infer<typeof ArtworkAiStatusRequestSchema>;

export const ArtworkAvailabilityRequestSchema = z.object({
  availability: availabilityEnum,
});

export const CreateReservationRequestSchema = z.object({
  artworkId: z.string().uuid(),
  buyerId: z.string().uuid(),
});

export const ArtworkArtistVerificationRequestSchema = z.object({
  status: verificationDecisionEnum,
  note: z.string().trim().optional(),
  reviewerId: z.string().uuid().optional(),
});

// --- Commerce ----------------------------------------------------------------

export const CartAddRequestSchema = z.object({
  buyerId: z.string().uuid(),
  artworkId: z.string().uuid(),
});

// carrier/trackingNumber are no longer supplied by the artist (Shipping
// Phase 3) -- the server generates a waybill itself (see
// commerce-service/src/domain/waybill.ts) so a shipment can't display a
// mistyped or fabricated tracking number.
export const ShipOrderRequestSchema = z.object({
  artistId: z.string().uuid(),
});

export const ConfirmReceivedRequestSchema = z.object({
  buyerId: z.string().uuid(),
});

export const OrderReturnRequestSchema = z.object({
  buyerId: z.string().uuid(),
  reason: z.string().trim().min(1).max(2000),
});

/** The admin's answer to a return request; Admin sends it to Commerce when a "return" complaint is resolved (true) or rejected (false). */
export const ReturnDecisionRequestSchema = z.object({
  approved: z.boolean(),
});

export const OrderReviewRequestSchema = z.object({
  buyerId: z.string().uuid(),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().optional(),
});

// Period bucketing for the artist earnings aggregate (§4.7 of the defect
// audit). `from`/`to` default to a 90-day trailing window when omitted —
// enforced service-side, not here, since the default depends on "now".
export const ArtistEarningsQuerySchema = z.object({
  period: z.enum(["day", "week", "month"]).default("day"),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});

export const ArtistTopArtworksQuerySchema = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  limit: z.coerce.number().int().positive().max(500).default(5),
});

export const RevenueTrendQuerySchema = z.object({
  from: z.string().date(),
  to: z.string().date(),
  period: z.enum(["day", "week", "month"]).default("day"),
});

/** Admin dashboard Top sellers: best-selling artworks by paid revenue in a date range (capped at the 100 ids one artwork lookup accepts). */
export const TopSellersQuerySchema = z.object({
  from: z.string().date(),
  to: z.string().date(),
  limit: z.coerce.number().int().positive().max(100).default(100),
});

export const AdminOrdersQuerySchema = z.object({
  status: z.enum(["pending", "confirmed", "paid", "shipped", "completed", "cancelled"]).optional(),
  buyerId: z.string().uuid().optional(), // auth user id of the buyer
  // Free text: the start of an order id or part of the buyer's name on the order. `artworkIds` are the artworks whose
  // title matched the same text (the artwork titles live in another service, so the caller resolves them).
  q: z.string().trim().min(1).max(100).optional(),
  artworkIds: z.string().optional().transform((v) => (v ? v.split(",").filter(Boolean) : [])).pipe(z.array(z.string().uuid()).max(200)),
  // Orders created from `from` (inclusive) up to `to` (exclusive), as ISO instants.
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(25),
});

// An admin corrects where an order that has not shipped yet is going.
export const OrderAddressUpdateRequestSchema = z.object({
  shippingAddress: CheckoutClientRequestSchema.shape.shippingAddress,
});

export const AdminArtworksQuerySchema = z.object({
  ai: z.enum(["yes"]).optional(),
  status: z.enum(["pending", "verified", "rejected"]).optional(),
  q: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(25),
});

export const AdminArtistsQuerySchema = z.object({
  status: z.enum(["pending", "verified", "rejected"]).optional(),
});

// --- Recommendation ------------------------------------------------------------

export const ToggleSavedRequestSchema = z.object({
  buyerId: z.string().uuid(),
  artworkId: z.string().uuid(),
});

export const ToggleFollowRequestSchema = z.object({
  buyerId: z.string().uuid(),
  artistId: z.string().uuid(),
});

// Recommendation owns privacy-preserving, once-per-artwork-per-viewer/day
// detail-view aggregates. The Gateway sends only the SHA-256 viewer hash;
// neither a Supabase user id nor the anonymous cookie value is persisted.
export const ArtworkViewRequestSchema = z.object({
  artworkId: z.string().uuid(),
  viewedOn: z.string().date(),
  viewerHash: z.string().regex(/^[a-f0-9]{64}$/),
});

export const RecordArtworkViewResponseSchema = z.object({
  recorded: z.boolean(),
});

export const ArtworkViewCountSchema = z.object({
  artworkId: z.string().uuid(),
  views: z.number().int().nonnegative(),
  // When the artwork was last viewed in the range (the list is ordered by it, newest first).
  lastViewedAt: z.string().optional(),
});

export const ArtistIdQuerySchema = z.object({ artistId: z.string().uuid() });

export const ArtistArtworkViewsQuerySchema = z
  .object({
    artistId: z.string().uuid(),
    from: z.string().date(),
    to: z.string().date(),
  })
  .refine((query) => query.from <= query.to, {
    message: "to must be on or after from",
    path: ["to"],
  });

export const ArtistArtworkViewsResponseSchema = z
  .object({
    artistId: z.string().uuid(),
    from: z.string().date(),
    to: z.string().date(),
    // At most the 20 most recently viewed artworks; the totals below always cover every artwork.
    items: z.array(ArtworkViewCountSchema),
    totalViews: z.number().int().nonnegative(),
    viewedArtworks: z.number().int().nonnegative(),
  })
  .refine((response) => response.from <= response.to, {
    message: "to must be on or after from",
    path: ["to"],
  })
  // A complete list adds up exactly; a capped list (fewer items than viewedArtworks) can only be at most the total.
  .refine((response) => {
    const listed = response.items.reduce((total, item) => total + item.views, 0);
    return response.viewedArtworks <= response.items.length ? response.totalViews === listed : response.totalViews >= listed;
  }, {
    message: "totalViews must equal the listed views when the list is complete, and be at least that when it is capped",
    path: ["totalViews"],
  });

// Most-viewed artworks across the whole catalogue (public Home carousel).
export const TopViewedQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
  limit: z.coerce.number().int().min(1).max(50).default(8),
});

export const TopViewedResponseSchema = z.object({
  items: z.array(ArtworkViewCountSchema),
});

// Per-view log for one artwork: when each (anonymous) view was recorded. The
// viewer hash never leaves Recommendation.
export const ArtworkViewLogQuerySchema = ArtistArtworkViewsQuerySchema.and(z.object({ artworkId: z.string().uuid() }));

export const ArtworkViewLogResponseSchema = z.object({
  artworkId: z.string().uuid(),
  items: z.array(z.object({ viewedAt: z.string() })),
  total: z.number().int().nonnegative(),
});

// Followers of one artist (newest first) with the date each started following.
export const ArtistFollowersQuerySchema = z.object({
  artistId: z.string().uuid(),
  from: z.string().date(),
  to: z.string().date(),
});

export const ArtistFollowersResponseSchema = z.object({
  artistId: z.string().uuid(),
  total: z.number().int().nonnegative(),
  newInRange: z.number().int().nonnegative(),
  items: z.array(z.object({ buyerId: z.string().uuid(), followedAt: z.string() })),
});

// Display names only — an artist never gets another user's email or phone.
export const AccountNamesQuerySchema = z.object({
  ids: z.string().min(1).transform((v) => v.split(",").filter(Boolean)).pipe(z.array(z.string().uuid()).max(200)),
});

// Admin user management. `role` buyer = "customer" in the UI.
export const AdminUsersQuerySchema = z.object({
  role: z.enum(["buyer", "artist"]),
  status: z.enum(["active", "suspended"]).optional(),
  q: z.string().trim().max(100).optional(),
  // Registration date range as ISO instants: `from` inclusive, `to` exclusive.
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(25),
});

// The admin Users list: the account query plus the artist verification statuses (those live in artist-artwork).
export const AdminUserListQuerySchema = AdminUsersQuerySchema.extend({
  status: z.enum(["active", "suspended", "pending", "verified", "rejected"]).optional(),
});

export const AccountUserLookupSchema = z.object({
  id: z.string().uuid(),
  authUserId: z.string().uuid(),
  fullName: z.string(),
  email: z.string(),
  role: z.enum(["buyer", "artist", "admin"]),
  createdAt: z.string(),
  suspendedAt: z.string().optional(),
  suspensionReason: z.string().optional(),
  // Latest report the artist wrote during the current suspension (absent when none, or not suspended).
  reportedAt: z.string().optional(),
});

// A suspended artist writing to the admin. One per 24 hours, enforced by the account service.
export const SuspensionReportRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

export const SuspensionReportSchema = z.object({
  id: z.string().uuid(),
  message: z.string(),
  createdAt: z.string(),
});

export const SuspensionReportStatusSchema = z.object({
  eligible: z.boolean(),
  nextReportAt: z.string().nullable(),
});

export const AccountUserIdsQuerySchema = z.object({
  ids: z.string().min(1).transform((v) => v.split(",").filter(Boolean)).pipe(z.array(z.string().uuid()).max(500)),
});

export const SuspendUserRequestSchema = z.object({
  actorAuthUserId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
});

export const ReactivateUserRequestSchema = z.object({
  actorAuthUserId: z.string().uuid(),
});

export const AccountNamesResponseSchema = z.object({
  items: z.array(z.object({ id: z.string().uuid(), fullName: z.string() })),
});

// In-app notifications (follow feature). recipientId is the artist id for
// kind "artist" and the buyer's auth user id for kind "buyer".
export const NotificationRecipientSchema = z.object({
  recipientKind: z.enum(["artist", "buyer"]),
  recipientId: z.string().uuid(),
});

export const NotificationListResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().uuid(),
      type: z.string(),
      data: z.record(z.string(), z.unknown()),
      readAt: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});

// Omit `id` to mark every notification of the recipient as read.
export const NotificationReadRequestSchema = NotificationRecipientSchema.extend({ id: z.string().uuid().optional() });

export const ArtworkPublishedNotifyRequestSchema = z.object({
  artistId: z.string().uuid(),
  artworkId: z.string().uuid(),
  title: z.string().min(1),
  artistName: z.string().min(1),
});

// Audience metric (§4.7): how many days back "the previous period" means.
export const ArtistAudienceQuerySchema = z.object({
  periodDays: z.coerce.number().int().positive().max(365).default(30),
});

// --- Verification --------------------------------------------------------------

export const ArtworkVerificationReviewRequestSchema = z
  .object({
    reviewerAuthUserId: z.string().uuid(),
    status: verificationDecisionEnum,
    note: z.string().trim().optional(),
    coaUrl: z.string().trim().optional(),
  })
  .refine((value) => value.status !== "rejected" || Boolean(value.note?.trim()), {
    message: "note is required when rejecting",
    path: ["note"],
  });

export const ArtistVerificationReviewRequestSchema = z
  .object({
    status: verificationDecisionEnum,
    note: z.string().trim().optional(),
  })
  .refine((value) => value.status !== "rejected" || Boolean(value.note?.trim()), {
    message: "note is required when rejecting",
    path: ["note"],
  });

// --- Room Preview ----------------------------------------------------------------

export const CreateBuyerRoomRequestSchema = z.object({
  buyerId: z.string().uuid(),
  name: z.string().trim().min(1),
  roomType: z.string().trim().min(1),
  wallColor: z.string().trim().optional(),
  imageUrl: z.string().trim().optional(),
});

export const RenameBuyerRoomRequestSchema = z.object({
  buyerId: z.string().uuid(),
  name: z.string().trim().min(1, "Give the layout a name").max(80, "Keep the name under 80 characters"),
});

export const CreatePlacementRequestSchema = z.object({
  buyerId: z.string().uuid(),
  artworkId: z.string().uuid(),
  scale: z.coerce.number().positive().optional(),
  positionX: z.coerce.number().optional(),
  positionY: z.coerce.number().optional(),
  rotation: z.coerce.number().optional(),
});

// --- Room Preview: 3D Exhibitions --------------------------------------------------
// Distinct from the 2D Placement schema above (see 3D Exhibition
// Implementation Plan §11). Ownership travels in the request the same way
// buyerId does for CreatePlacementRequest: the Gateway establishes identity
// and role, requesterId/requesterRole let room-preview-service enforce it
// server-side (exhibition-repository.ts) rather than trusting the caller.
// Status starts at "draft" on create; only the update route can change it.

const exhibitionCreatorTypeSchema = z.enum(["artist", "admin"]);
const exhibitionStatusSchema = z.enum(["draft", "artists", "published", "archived"]);
const exhibitionSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slug must be lowercase letters, numbers, and hyphens");

export const EXHIBITION_ROOM_TEMPLATE_IDS = [
  "white-cube",
  "warm-gallery",
  "black-box",
  "industrial-gallery",
  "art-gallery-two-room",
  "art-gallery-single-room",
  "space-gallery-classroom",
  "moon-landing-hall",
  "museum-conservation-studio",
  "aquarium-gallery",
  "office-lobby-model",
  "hotel-lobby-model",
  "covered-market-hall",
  "modern-showroom",
  "vr-modern-gallery-room",
  "richards-art-gallery",
  "vr-modern-gallery-decorated",
  "wood-skylight-gallery",
  "gallery-3-fitz-favourites",
  "the-picture-gallery",
  "vr-gallery-house-baked",
  "art-gallery",
  "sbhs-art-gallery",
  "vr-gallery-round-baked",
  "abandoned-vr-gallery",
  "hallwyl-museum-first-floor",
  "the-morning-room",
  "the-smoking-room",
  "vr-gallery-04-underground",
  "vr-gallery-product-painting",
  "vr-gallery-japanese-garden",
] as const;
export const ExhibitionRoomTemplateIdSchema = z.enum(EXHIBITION_ROOM_TEMPLATE_IDS);
export type ExhibitionRoomTemplateId = z.infer<typeof ExhibitionRoomTemplateIdSchema>;

// Capped at 10 (the fixed template size) so the existing placement position
// bounds (+/-5, see builderPositionX/Z below) and camera far plane stay
// valid without also having to widen those.
const exhibitionRoomDimensionSchema = z.coerce.number().finite().min(6).max(10);
const exhibitionWallColorSchema = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "wallColor must be a 6-digit hex color, e.g. #f5f3ee");
const exhibitionSceneWallpaperSchema = z.enum(["linen", "brick", "dots", "stripes", "geometric", "floral", "mosaic", "terrazzo"]).or(z.string().url().max(2048)).nullable().optional();

/** One wall segment in an Artsteps-style custom floor plan. */
const sceneWallSchema = z.object({
  id: z.string().min(1),
  start: z.tuple([z.number(), z.number()]),
  end: z.tuple([z.number(), z.number()]),
  height: z.number().positive().default(3.2),
  thickness: z.number().positive().default(0.15),
  wallpaper: exhibitionSceneWallpaperSchema,
});

const exhibitionSceneLevelSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  elevation: z.number().finite().min(-100).max(100),
  floor: z.object({
    width: z.number().finite().positive().max(100),
    depth: z.number().finite().positive().max(100),
  }).strict(),
}).strict();

const exhibitionSceneWallSchema = z.object({
  id: z.string().trim().min(1).max(64),
  levelId: z.string().trim().min(1).max(64),
  start: z.tuple([z.number().finite(), z.number().finite()]),
  end: z.tuple([z.number().finite(), z.number().finite()]),
  height: z.number().finite().positive().max(20),
  thickness: z.number().finite().positive().max(2),
  wallpaper: exhibitionSceneWallpaperSchema,
}).strict();

const exhibitionSceneColorSchema = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "must be a 6-digit hex color");
const exhibitionSceneStyleSchema = z.object({
  wallColor: exhibitionSceneColorSchema,
  floorColor: exhibitionSceneColorSchema,
  ceilingColor: exhibitionSceneColorSchema,
  environmentColor: exhibitionSceneColorSchema,
  lightColor: exhibitionSceneColorSchema,
  wallMaterial: z.enum(["matte", "satin", "polished"]),
  floorMaterial: z.enum(["matte", "satin", "polished"]),
  ceilingMaterial: z.enum(["matte", "satin", "polished"]).optional(),
  wallWallpaper: exhibitionSceneWallpaperSchema,
  floorWallpaper: exhibitionSceneWallpaperSchema,
  ceilingWallpaper: exhibitionSceneWallpaperSchema,
  ambientLightIntensity: z.number().finite().min(0).max(4),
  directionalLightIntensity: z.number().finite().min(0).max(8),
}).strict();
const exhibitionSceneImagePlacementSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(255),
  imageUrl: z.string().trim().min(1).max(2048),
  widthMeters: z.number().finite().positive().max(50),
  heightMeters: z.number().finite().positive().max(50),
  wallId: z.string().trim().min(1).max(64),
  positionX: z.number().finite(),
  positionY: z.number().finite(),
  positionZ: z.number().finite(),
  rotationX: z.number().finite().min(-360).max(360).optional(),
  rotationY: z.number().finite().min(-360).max(360),
  rotationZ: z.number().finite().min(-360).max(360).optional(),
}).strict();
const exhibitionSceneDoorSchema = z.object({
  id: z.string().trim().min(1).max(64),
  levelId: z.string().trim().min(1).max(64),
  wallId: z.string().trim().min(1).max(64),
  type: z.enum(["single", "double"]),
  along: z.number().finite().nonnegative(),
}).strict();
const exhibitionSceneWindowSchema = z.object({
  id: z.string().trim().min(1).max(64),
  levelId: z.string().trim().min(1).max(64),
  wallId: z.string().trim().min(1).max(64),
  type: z.enum(["center", "top", "panoramic"]),
  along: z.number().finite().min(0).max(71),
}).strict();
const exhibitionSceneStairSchema = z.object({
  id: z.string().trim().min(1).max(64),
  levelId: z.string().trim().min(1).max(64),
  type: z.enum(["straight", "l-left", "l-right", "u-left", "u-right"]),
  position: z.tuple([z.number().finite().min(-25).max(25), z.number().finite().min(-25).max(25)]),
  rotationY: z.number().finite().optional(),
  toLevelId: z.string().trim().min(1).max(64).optional(),
}).strict();
const exhibitionSceneDecorationSchema = z.object({
  id: z.string().trim().min(1).max(64),
  levelId: z.string().trim().min(1).max(64),
  kind: z.enum(EXHIBITION_DECORATION_KINDS),
  position: z.tuple([z.number().finite().min(-25).max(25), z.number().finite().min(-25).max(25)]),
  rotationY: z.number().finite(),
}).strict();
const exhibitionSceneGuidedPointSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
  order: z.number().int().min(1).max(100),
  visitDurationSeconds: z.number().int().min(1).max(3600),
  position: z.tuple([z.number().finite().min(-25).max(25), z.number().finite().min(-25).max(25)]).nullable(),
  cameraHeight: z.number().finite().min(MIN_GUIDED_CAMERA_HEIGHT).max(MAX_GUIDED_CAMERA_HEIGHT).optional(),
  cameraPitch: z.number().finite().min(-Math.PI / 2).max(Math.PI / 2).optional(),
  cameraYaw: z.number().finite().min(-Math.PI * 2).max(Math.PI * 2).optional(),
  cameraRoll: z.number().finite().min(-Math.PI * 2).max(Math.PI * 2).optional(),
  audioUrl: z.string().url().max(2048).optional(),
}).strict();
const exhibitionSceneGuidedPathSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  levelId: z.string().trim().min(1).max(64),
  visible: z.boolean(),
  points: z.array(exhibitionSceneGuidedPointSchema).max(100),
}).strict();

export const DEFAULT_SPOTLIGHT_BEAM_WIDTH = 60;
export const MIN_SPOTLIGHT_BEAM_WIDTH = 10;
export const MAX_SPOTLIGHT_BEAM_WIDTH = 150;

export const ExhibitionSceneDocumentSchema = z.object({
  version: z.literal(1),
  /** Preserve original model paintings only for explicitly curated exhibitions. */
  builtinArtworks: z.boolean().optional(),
  activeLevelId: z.string().trim().min(1).max(64),
  levels: z.array(exhibitionSceneLevelSchema).min(1).max(MAX_EXHIBITION_LEVELS),
  walls: z.array(exhibitionSceneWallSchema).max(500),
  doors: z.array(exhibitionSceneDoorSchema).max(500).optional(),
  windows: z.array(exhibitionSceneWindowSchema).max(200).optional(),
  stairs: z.array(exhibitionSceneStairSchema).max(100).optional(),
  style: exhibitionSceneStyleSchema.optional(),
  imagePlacements: z.array(exhibitionSceneImagePlacementSchema).max(200).optional(),
  lights: z.array(z.object({ id: z.string().trim().min(1).max(64), levelId: z.string().trim().min(1).max(64), type: z.enum(["fixture", "source"]), position: z.tuple([z.number().finite().min(-25).max(25), z.number().finite().min(0).max(20), z.number().finite().min(-25).max(25)]), rotation: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).optional(), direction: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).optional(), color: exhibitionSceneColorSchema, intensity: z.number().finite().min(0).max(50), distance: z.number().finite().min(0.1).max(30), beamWidth: z.number().finite().min(MIN_SPOTLIGHT_BEAM_WIDTH).max(MAX_SPOTLIGHT_BEAM_WIDTH).optional() }).strict()
    // Normalize older fixture records to placed light sources.
    .transform(({ rotation: _rotation, ...light }) => ({ ...light, type: "source" as const }))).max(32).optional(),
  decorations: z.array(exhibitionSceneDecorationSchema).max(MAX_EXHIBITION_DECORATIONS).optional(),
  guidedPaths: z.array(exhibitionSceneGuidedPathSchema).max(30).optional(),
  viewerSpawn: exhibitionSceneGuidedPointSchema.pick({ cameraHeight: true, cameraPitch: true, cameraYaw: true, cameraRoll: true }).extend({
    levelId: z.string().trim().min(1).max(64),
    position: z.tuple([z.number().finite().min(-25).max(25), z.number().finite().min(-25).max(25)]),
  }).strict().optional(),
}).strict().superRefine((scene, context) => {
  const levelIds = new Set(scene.levels.map((level) => level.id));
  scene.lights?.forEach((light, index) => {
    if (!levelIds.has(light.levelId)) context.addIssue({ code: "custom", path: ["lights", index, "levelId"], message: "Light must reference a level" });
  });
  scene.decorations?.forEach((decoration, index) => {
    if (!levelIds.has(decoration.levelId)) context.addIssue({ code: "custom", path: ["decorations", index, "levelId"], message: "Decoration must reference a level" });
  });
  if (scene.viewerSpawn && !levelIds.has(scene.viewerSpawn.levelId)) {
    context.addIssue({ code: "custom", path: ["viewerSpawn", "levelId"], message: "Viewer start must reference a level" });
  }
  if (!levelIds.has(scene.activeLevelId)) {
    context.addIssue({ code: "custom", path: ["activeLevelId"], message: "activeLevelId must reference a level" });
  }
  scene.walls.forEach((wall, index) => {
    if (!levelIds.has(wall.levelId)) {
      context.addIssue({ code: "custom", path: ["walls", index, "levelId"], message: "wall levelId must reference a level" });
    }
  });
  scene.doors?.forEach((door, index) => {
    if (!levelIds.has(door.levelId)) {
      context.addIssue({ code: "custom", path: ["doors", index, "levelId"], message: "door levelId must reference a level" });
    }
    const wall = scene.walls.find((candidate) => candidate.id === door.wallId);
    if (!wall) {
      context.addIssue({ code: "custom", path: ["doors", index, "wallId"], message: "door wallId must reference a wall" });
    } else if (wall.levelId !== door.levelId) {
      context.addIssue({ code: "custom", path: ["doors", index, "levelId"], message: "door levelId must match its wall" });
    }
  });
  scene.windows?.forEach((window, index) => {
    if (!levelIds.has(window.levelId)) {
      context.addIssue({ code: "custom", path: ["windows", index, "levelId"], message: "window levelId must reference a level" });
    }
    const wall = scene.walls.find((candidate) => candidate.id === window.wallId);
    if (!wall) {
      context.addIssue({ code: "custom", path: ["windows", index, "wallId"], message: "window wallId must reference a wall" });
    } else if (wall.levelId !== window.levelId) {
      context.addIssue({ code: "custom", path: ["windows", index, "levelId"], message: "window levelId must match its wall" });
    }
  });
  scene.stairs?.forEach((stair, index) => {
    if (!levelIds.has(stair.levelId)) {
      context.addIssue({ code: "custom", path: ["stairs", index, "levelId"], message: "stair levelId must reference a level" });
    }
    if (stair.toLevelId && (!levelIds.has(stair.toLevelId) || stair.toLevelId === stair.levelId)) {
      context.addIssue({ code: "custom", path: ["stairs", index, "toLevelId"], message: "stair destination must reference another level" });
    }
  });
  scene.guidedPaths?.forEach((path, pathIndex) => {
    if (!levelIds.has(path.levelId)) {
      context.addIssue({ code: "custom", path: ["guidedPaths", pathIndex, "levelId"], message: "path levelId must reference a level" });
    }
  });
});

export const CreateExhibitionRequestSchema = z.object({
  type: z.enum(["individual", "public", "private"]).optional(),
  contentKind: z.enum(["regular", "ai"]).optional(),
  fillMode: z.enum(["manual", "open_call", "auto"]).optional(),
  themeStyle: z.string().trim().min(1).max(100).optional(),
  creatorType: exhibitionCreatorTypeSchema,
  creatorId: z.string().uuid(),
  title: z.string().trim().min(1),
  slug: exhibitionSlugSchema,
  description: z.string().trim().optional(),
  roomTemplateId: ExhibitionRoomTemplateIdSchema,
  roomWidth: exhibitionRoomDimensionSchema.optional(),
  roomDepth: exhibitionRoomDimensionSchema.optional(),
  wallColor: exhibitionWallColorSchema.optional(),
  wallSegments: z.array(sceneWallSchema).optional(),
  scene: ExhibitionSceneDocumentSchema.optional(),
  featured: z.boolean().optional(),
});

/** Admin switches for the AI galleries the system fills and opens on its own. */
export const AiGallerySettingsRequestSchema = z.object({
  autoCreate: z.boolean().optional(),
  /** One of the premade gallery templates, or null for "the one with the most slots". */
  templateId: z.string().trim().min(1).max(100).nullable().optional(),
});
export const AiGallerySyncRequestSchema = z.object({
  /** Also open a room for a partial batch of works instead of waiting for a full room. */
  createNow: z.boolean().optional(),
});
export type AiGallerySettings = { autoCreate: boolean; templateId: string | null };

export const InviteMemberRequestSchema = z.object({ artistId: z.string().uuid() });
export const RespondInviteRequestSchema = z.object({ accept: z.boolean() });

export const ExhibitionContributionRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("place"), wallPlacement: z.object({ wallId: z.string().min(1).max(200), along: z.number().finite(), height: z.number().finite(), side: z.enum(["front", "back"]) }).optional(), slotId: z.string().min(1).max(200), artworkId: z.string().uuid(), placementId: z.string().uuid().optional() }),
  z.object({ action: z.literal("withdraw"), placementId: z.string().uuid() }),
  z.object({ action: z.literal("remove"), placementId: z.string().uuid(), reasonCode: z.enum(["UNSUITABLE_POSITION", "UNSUITABLE_ARTWORK"]), note: z.string().trim().max(2000).optional() }),
]);

export const UpdateExhibitionRequestSchema = z.object({
  themeStyle: z.string().trim().min(1).max(100).optional(),
  requesterId: z.string().uuid(),
  requesterRole: exhibitionCreatorTypeSchema,
  title: z.string().trim().min(1).optional(),
  slug: exhibitionSlugSchema.optional(),
  description: z.string().trim().optional(),
  roomTemplateId: ExhibitionRoomTemplateIdSchema.optional(),
  roomWidth: exhibitionRoomDimensionSchema.optional(),
  roomDepth: exhibitionRoomDimensionSchema.optional(),
  wallColor: exhibitionWallColorSchema.optional(),
  wallSegments: z.array(sceneWallSchema).optional(),
  scene: ExhibitionSceneDocumentSchema.optional(),
  status: exhibitionStatusSchema.optional(),
  featured: z.boolean().optional(),
  musicTrackId: z.string().uuid().nullable().optional(),
});

export const CreateExhibitionPlacementRequestSchema = z.object({
  requesterId: z.string().uuid(),
  requesterRole: exhibitionCreatorTypeSchema,
  artworkId: z.string().uuid(),
  positionX: z.coerce.number().optional(),
  positionY: z.coerce.number().optional(),
  positionZ: z.coerce.number().optional(),
  rotationX: z.coerce.number().optional(),
  rotationY: z.coerce.number().optional(),
  rotationZ: z.coerce.number().optional(),
  scale: z.coerce.number().positive().optional(),
  wallId: z.string().trim().optional(),
  frameStyle: z.string().trim().optional(),
  order: z.coerce.number().int().optional(),
});

export const UpdateExhibitionPlacementRequestSchema = z.object({
  requesterId: z.string().uuid(),
  requesterRole: exhibitionCreatorTypeSchema,
  positionX: z.coerce.number().optional(),
  positionY: z.coerce.number().optional(),
  positionZ: z.coerce.number().optional(),
  rotationX: z.coerce.number().optional(),
  rotationY: z.coerce.number().optional(),
  rotationZ: z.coerce.number().optional(),
  scale: z.coerce.number().positive().optional(),
  wallId: z.string().trim().optional(),
  frameStyle: z.string().trim().optional(),
  order: z.coerce.number().int().optional(),
});

// Public Gateway inputs for the shared artist/admin exhibition builder. Actor
// identity is deliberately absent: the Gateway derives it from Supabase auth.
export const EXHIBITION_BUILDER_ROOM_TEMPLATE_ID = "white-cube" as const;

export const CreateExhibitionBuilderRequestSchema = z.object({
  type: z.enum(["individual", "public", "private"]).optional(),
  /** "ai" makes an AI exhibition: it hangs only AI-labelled works. */
  contentKind: z.enum(["regular", "ai"]).optional(),
  fillMode: z.enum(["manual", "open_call", "auto"]).optional(),
  themeStyle: z.string().trim().min(1).max(100).optional(),
  title: z.string().trim().min(1).max(120),
  slug: exhibitionSlugSchema,
  description: z.string().trim().max(2000).optional(),
  roomTemplateId: ExhibitionRoomTemplateIdSchema,
  roomWidth: exhibitionRoomDimensionSchema.optional(),
  roomDepth: exhibitionRoomDimensionSchema.optional(),
  wallColor: exhibitionWallColorSchema.optional(),
  wallSegments: z.array(sceneWallSchema).optional(),
  scene: ExhibitionSceneDocumentSchema.optional(),
}).strict();

export const UpdateExhibitionBuilderRequestSchema = z.object({
  themeStyle: z.string().trim().min(1).max(100).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  slug: exhibitionSlugSchema.optional(),
  description: z.string().trim().max(2000).optional(),
  roomTemplateId: ExhibitionRoomTemplateIdSchema.optional(),
  roomWidth: exhibitionRoomDimensionSchema.optional(),
  roomDepth: exhibitionRoomDimensionSchema.optional(),
  wallColor: exhibitionWallColorSchema.optional(),
  wallSegments: z.array(sceneWallSchema).optional(),
  scene: ExhibitionSceneDocumentSchema.optional(),
  status: exhibitionStatusSchema.optional(),
  featured: z.boolean().optional(),
  musicTrackId: z.string().uuid().nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one exhibition field is required");

const builderPositionX = z.number().finite().min(-5).max(5);
const builderPositionY = z.number().finite().min(0).max(3.2);
const builderPositionZ = z.number().finite().min(-5).max(5);
const builderRotation = z.number().finite().min(-360).max(360);
const builderScale = z.number().finite().positive().max(5);
const builderWall = z.enum(["front", "back", "left", "right"]);
const builderFrame = z.enum(["dark-wood", "light-wood", "black", "white"]);

export const CreateExhibitionBuilderPlacementRequestSchema = z.object({
  artworkId: z.string().uuid(),
  positionX: builderPositionX,
  positionY: builderPositionY,
  positionZ: builderPositionZ,
  rotationX: builderRotation,
  rotationY: builderRotation,
  rotationZ: builderRotation,
  scale: builderScale,
  wallId: builderWall,
  frameStyle: builderFrame,
  order: z.number().int().nonnegative().optional(),
}).strict();

export const UpdateExhibitionBuilderPlacementRequestSchema = z.object({
  positionX: builderPositionX.optional(),
  positionY: builderPositionY.optional(),
  positionZ: builderPositionZ.optional(),
  rotationX: builderRotation.optional(),
  rotationY: builderRotation.optional(),
  rotationZ: builderRotation.optional(),
  scale: builderScale.optional(),
  wallId: builderWall.optional(),
  frameStyle: builderFrame.optional(),
  order: z.number().int().nonnegative().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one placement field is required");

// --- Admin -----------------------------------------------------------------------

export const CreateComplaintRequestSchema = z
  .object({
    reporterId: z.string().uuid(),
    orderId: z.string().uuid().optional(),
    artworkId: z.string().uuid().optional(),
    reason: z.string().trim().min(1),
    // A link the admin may open from the complaint popup: web addresses only.
    evidenceUrl: z.string().trim().max(500).refine((value) => !value || /^https?:\/\//i.test(value), "evidenceUrl must be an http(s) address").optional(),
    /** An artist's dispute of an AI label carries what the detector said, so the admin sees it next to the artist's reason. */
    kind: z.enum(["report", "ai_flag_dispute"]).optional(), // a "return" is never filed here: Commerce's ReturnRequested event opens it
    aiScore: z.number().min(0).max(1).optional(),
    aiModel: z.string().trim().max(100).optional(),
  })
  .refine((data) => data.orderId !== undefined || data.artworkId !== undefined, {
    message: "Either orderId or artworkId is required",
    path: ["orderId"],
  })
  .refine((data) => data.kind !== "ai_flag_dispute" || data.artworkId !== undefined, {
    message: "A dispute names the artwork",
    path: ["artworkId"],
  });

export const ResolveComplaintRequestSchema = z.object({
  status: z.enum(["resolved", "rejected"]),
  note: z.string().trim().optional(),
  /** The admin deciding; recorded on an AI-label dispute. The Gateway fills it from the signed-in admin. */
  reviewerId: z.string().uuid().optional(),
});

/** Admin-service tells recommendation a complaint was decided so the reporter gets a bell notification. */
export const ComplaintResolvedNotifyRequestSchema = z.object({
  reporterId: z.string().uuid(),
  complaintId: z.string().uuid(),
  orderId: z.string().uuid().nullable().optional(),
  status: z.enum(["resolved", "rejected"]),
  note: z.string().max(1000).optional(),
});

export const ComplaintsByReporterQuerySchema = z.object({ reporterId: z.string().uuid() });

// --- Gateway: image upload relay (G-05) --------------------------------
// `POST /api/uploads/image` is a Gateway-only public route (not an internal
// service route, so it isn't in routes.ts) that relays a browser-uploaded
// file into Supabase Storage and returns its public URL. The allow-list and
// size cap are shared constants so the Gateway route and any future client
// pre-check use the exact same rule, and the response is validated against
// this schema before being sent (same "executable response contract"
// pattern as CollectionsListResponseSchema).
export const IMAGE_UPLOAD_ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
export const IMAGE_UPLOAD_MAX_BYTES = 5_000_000; // 5MB — a single artwork photo; not a bulk-media endpoint.

export const ImageUploadResponseSchema = z.object({
  url: z.string().url(),
  /** Catalog colour names found in the image itself; empty when the image could not be read. */
  dominantColors: z.array(z.string()).optional(),
  /** A provenance marker (C2PA / IPTC / generator name) was found inside the file. Informational: the server re-reads it from the token. */
  aiMetadataHit: z.boolean().optional(),
  /** Open-source detector probability the image is AI-generated; absent when the detector was unavailable. */
  aiScore: z.number().min(0).max(1).optional(),
  /** Likely WikiArt art movements of the picture, best first; suggestions only, absent when the classifier was unavailable. */
  styleSuggestions: z.array(z.object({ style: z.string().min(1), confidence: z.number().min(0).max(1) })).optional(),
  /** Likely WikiArt genres (what the picture shows), best first; suggestions only. */
  genreSuggestions: z.array(z.object({ genre: z.string().min(1), confidence: z.number().min(0).max(1) })).optional(),
  /** Likely artwork types (how the work is made), best first; suggestions only. */
  techniqueSuggestions: z.array(z.object({ technique: z.string().min(1), confidence: z.number().min(0).max(1) })).optional(),
  /** Perceptual hash of the picture (signed 64-bit decimal); informational, the server re-reads it from the token. */
  phash: z.string().optional(),
  /** Signed claim of the above, bound to `url`; send it back with the artwork so a browser cannot change the result. */
  detectionToken: z.string().optional(),
});

// --- Gateway -> Commerce: Stripe webhook relay (Phase 6, G-04) --------------
// The Gateway's `POST /api/webhooks/stripe` verifies the raw-body HMAC
// signature (a step this schema deliberately does not — signature
// verification needs the exact raw bytes, not this already-parsed JSON)
// and relays the verified event to Commerce's `POST
// /v1/commerce/payments/webhook`. `data.object`'s shape varies by Stripe
// event type (Checkout Session, PaymentIntent, Charge, ...), so it's
// validated loosely here; the handler narrows it per `type`.
export const StripeWebhookRelaySchema = z.object({
  id: z.string().trim().min(1),
  type: z.string().trim().min(1),
  data: z.object({
    object: z.record(z.string(), z.unknown()),
  }),
});

// MoMo IPN: verified (HMAC) by Commerce, so the Gateway relays the body untouched.
export const MomoIpnRelaySchema = z.record(z.string(), z.unknown());

// SePay webhook: the Gateway forwards the Authorization header and the transaction body; Commerce checks the API key.
export const SepayWebhookRelaySchema = z.object({
  authorization: z.string().optional(),
  payload: z.object({
    id: z.union([z.number(), z.string()]),
    transferType: z.string(),
    transferAmount: z.number(),
    content: z.string().nullish(),
    code: z.string().nullish(),
  }).passthrough(),
});

export type ArtworkSearchQuery = z.infer<typeof ArtworkSearchQuerySchema>;
export type StripeWebhookRelay = z.infer<typeof StripeWebhookRelaySchema>;
export type ImageUploadResponse = z.infer<typeof ImageUploadResponseSchema>;
export type CheckoutClientRequest = z.infer<typeof CheckoutClientRequestSchema>;
export type CheckoutRequest = z.infer<typeof CheckoutRequestSchema>;
export type CheckoutConfirmRequest = z.infer<typeof CheckoutConfirmRequestSchema>;
export type CheckoutCancelRequest = z.infer<typeof CheckoutCancelRequestSchema>;
export type ShippingQuoteRequest = z.infer<typeof ShippingQuoteRequestSchema>;
export type AccountSyncRequest = z.infer<typeof AccountSyncRequestSchema>;
export type AdminUsersQuery = z.infer<typeof AdminUsersQuerySchema>;
export type AdminUserListQuery = z.infer<typeof AdminUserListQuerySchema>;
export type AccountUserLookup = z.infer<typeof AccountUserLookupSchema>;
export type SuspensionReport = z.infer<typeof SuspensionReportSchema>;
export type SuspensionReportStatus = z.infer<typeof SuspensionReportStatusSchema>;
export type AccountUpdateRequest = z.infer<typeof AccountUpdateRequestSchema>;
export type ArtistProfileUpdateRequest = z.infer<typeof ArtistProfileUpdateRequestSchema>;
export type ArtistResubmitRequest = z.infer<typeof ArtistResubmitRequestSchema>;
export type ArtistSuspensionRequest = z.infer<typeof ArtistSuspensionRequestSchema>;
export type AdminNotificationCreate = z.infer<typeof AdminNotificationCreateSchema>;
export type AddressInput = z.infer<typeof AddressInputSchema>;
export type AddressUpdate = z.infer<typeof AddressUpdateSchema>;
export type Address = z.infer<typeof AddressSchema>;
export type SignupRequest = z.infer<typeof SignupRequestSchema>;
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;
export type CollectionResponse = z.infer<typeof CollectionSchema>;
export type EnsureArtistProfileRequest = z.infer<typeof EnsureArtistProfileRequestSchema>;
export type ArtworkCreateRequest = z.infer<typeof ArtworkCreateRequestSchema>;
export type ArtworkUpdateRequest = z.infer<typeof ArtworkUpdateRequestSchema>;
export type ArtworkAvailabilityRequest = z.infer<typeof ArtworkAvailabilityRequestSchema>;
export type CreateReservationRequest = z.infer<typeof CreateReservationRequestSchema>;
export type ArtworkArtistVerificationRequest = z.infer<typeof ArtworkArtistVerificationRequestSchema>;
export type CartAddRequest = z.infer<typeof CartAddRequestSchema>;
export type ShipOrderRequest = z.infer<typeof ShipOrderRequestSchema>;
export type NotificationList = z.infer<typeof NotificationListResponseSchema>;
export type ArtistFollowers = z.infer<typeof ArtistFollowersResponseSchema>;
export type TopViewed = z.infer<typeof TopViewedResponseSchema>;
export type ArtworkViewLog = z.infer<typeof ArtworkViewLogResponseSchema>;
export type ArtistEarningsQuery = z.infer<typeof ArtistEarningsQuerySchema>;
export type ArtistAudienceQuery = z.infer<typeof ArtistAudienceQuerySchema>;
export type ArtistTopArtworksQuery = z.infer<typeof ArtistTopArtworksQuerySchema>;
export type RevenueTrendQuery = z.infer<typeof RevenueTrendQuerySchema>;
export type RevenueTrendPoint = { period: string; amount: number };
export type AdminOrdersQuery = z.infer<typeof AdminOrdersQuerySchema>;
export type OrderAddressUpdateRequest = z.infer<typeof OrderAddressUpdateRequestSchema>;
export type AdminArtworksQuery = z.infer<typeof AdminArtworksQuerySchema>;
export type AdminArtistsQuery = z.infer<typeof AdminArtistsQuerySchema>;
export type ConfirmReceivedRequest = z.infer<typeof ConfirmReceivedRequestSchema>;
export type OrderReviewRequest = z.infer<typeof OrderReviewRequestSchema>;
export type OrderReturnRequest = z.infer<typeof OrderReturnRequestSchema>;
export type ReturnDecisionRequest = z.infer<typeof ReturnDecisionRequestSchema>;
export type ToggleSavedRequest = z.infer<typeof ToggleSavedRequestSchema>;
export type ToggleFollowRequest = z.infer<typeof ToggleFollowRequestSchema>;
export type ArtworkVerificationReviewRequest = z.infer<typeof ArtworkVerificationReviewRequestSchema>;
export type ArtistVerificationReviewRequest = z.infer<typeof ArtistVerificationReviewRequestSchema>;
export type CreateBuyerRoomRequest = z.infer<typeof CreateBuyerRoomRequestSchema>;
export type CreatePlacementRequest = z.infer<typeof CreatePlacementRequestSchema>;
export type CreateExhibitionRequest = z.infer<typeof CreateExhibitionRequestSchema>;
export type UpdateExhibitionRequest = z.infer<typeof UpdateExhibitionRequestSchema>;
export type CreateExhibitionPlacementRequest = z.infer<typeof CreateExhibitionPlacementRequestSchema>;
export type UpdateExhibitionPlacementRequest = z.infer<typeof UpdateExhibitionPlacementRequestSchema>;
export type CreateExhibitionBuilderRequest = z.infer<typeof CreateExhibitionBuilderRequestSchema>;
export type UpdateExhibitionBuilderRequest = z.infer<typeof UpdateExhibitionBuilderRequestSchema>;
export type CreateExhibitionBuilderPlacementRequest = z.infer<typeof CreateExhibitionBuilderPlacementRequestSchema>;
export type UpdateExhibitionBuilderPlacementRequest = z.infer<typeof UpdateExhibitionBuilderPlacementRequestSchema>;
export type CreateComplaintRequest = z.infer<typeof CreateComplaintRequestSchema>;
export type ResolveComplaintRequest = z.infer<typeof ResolveComplaintRequestSchema>;
