import { verifyActor } from "@atelier/config/principal";
import { ArtistArtworkListQuerySchema, ArtworkIdsQuerySchema, ArtworkListQuerySchema } from "@atelier/contracts";
import { createServiceServer, getPort, readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { requestInternalService } from "@atelier/config/service-client";
import { createLogger } from "@atelier/config/logger";
import { ArtworkAiStatusRequestSchema, ArtistIdQuerySchema, AccountUserIdsQuerySchema, applyLiveSale, isSaleActive, PricingSettingsUpdateSchema, AdminArtworksQuerySchema, ArtistProfileUpdateRequestSchema, ArtistResubmitRequestSchema, ArtistSuspensionRequestSchema, ArtworkArtistVerificationRequestSchema, ArtworkAvailabilityRequestSchema, ArtworkCreateRequestSchema, ArtworkUpdateRequestSchema, CreateReservationRequestSchema, EnsureArtistProfileRequestSchema, parseBody } from "@atelier/contracts";
import { notifyAdmin } from "@atelier/config/admin-notify";
import { ArtistVerifiedPayloadSchema, ArtworkVerifiedPayloadSchema } from "@atelier/contracts/events";
import { consumeEvents, runOutboxPublisher, type ConsumedEvent } from "@atelier/events";
import { ping, type PoolClient } from "@atelier/persistence";
import { health } from "./health.ts";
import { FitzArtworkImportRequestSchema, PremadeArtworkImportRequestSchema } from "@atelier/contracts";
import { importCuratedArtwork, listImportedArtworks } from "./infrastructure/curated-import-repository.ts";
import { getPricingOverview, getSaleSettings, saveSaleSettings } from "./infrastructure/pricing-repository.ts";
import { listAiLabelledArtworks, setPersistedAiStatus, commitReservation, countArtworksByArtist, countVerificationStatuses, createPersistedArtwork, ensureArtistProfile, findPersistedArtist, findPersistedArtistByUserId, findPersistedArtwork, listPersistedArtistArtworkIds, listPersistedArtistArtworks, listPersistedArtists, listPersistedArtworks, listPersistedArtworksByIds, listPersistedArtworksForAdmin, releaseExpiredReservations, releaseReservation, deletePersistedArtwork, reserveArtwork, resubmitPersistedArtist, setArtistSuspendedByUser, updatePersistedArtistProfile, updatePersistedArtistVerification, updatePersistedArtwork, updatePersistedArtworkVerification, updatePersistedAvailability } from "./infrastructure/catalog-repository.ts";

function validationError(response: Parameters<ServiceRouteHandler>[0]["response"], correlationId: string, parsed: { code: "VALIDATION_ERROR"; message: string; field?: string }) {
  return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
}

const logger = createLogger("artist-artwork");

/** Base prices by default; sale prices only when the caller asks with ?pricing=effective. */
async function withSale<T extends { price: number }>(items: T[], url: URL): Promise<T[]> {
  if (url.searchParams.get("pricing") !== "effective") return items;
  return applyLiveSale(items, getSaleSettings, new Date(), (error) => logger.error("pricing lookup failed, serving base prices", { error }));
}

function authorizeArtist(context: Pick<Parameters<ServiceRouteHandler>[0], "request" | "response" | "correlationId">, artistId?: string): boolean {
  const actor = verifyActor(context.request.headers["x-actor"]?.toString());
  const status = !actor ? 401 : actor.role !== "artist" || !actor.artistId || (artistId !== undefined && actor.artistId !== artistId) ? 403 : 0;
  if (!status) return true;
  writeServiceError(context.response, status, { code: status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: "A matching signed artist is required", correlationId: context.correlationId, retryable: false });
  return false;
}

const routes: Record<string, ServiceRouteHandler> = {
  "GET /v1/artist-artwork/imports/premade": async ({ response, correlationId }) => {
    return writeServiceJson(response, 200, { items: await listImportedArtworks(["fitzwilliam", "hallwyl", "sbhs"]) }, correlationId);
  },
  "POST /v1/artist-artwork/imports/premade": async ({ request, response, correlationId }) => {
    const parsed = parseBody(PremadeArtworkImportRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    return writeServiceJson(response, 200, await importCuratedArtwork(parsed.data, correlationId), correlationId);
  },
  "GET /v1/artist-artwork/imports/fitz": async ({ response, correlationId }) => {
    return writeServiceJson(response, 200, { items: await listImportedArtworks() }, correlationId);
  },
  "POST /v1/artist-artwork/imports/fitz": async ({ request, response, correlationId }) => {
    const parsed = parseBody(FitzArtworkImportRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    return writeServiceJson(response, 200, await importCuratedArtwork(parsed.data, correlationId), correlationId);
  },
  "GET /v1/artist-artwork/artworks": async ({ url, response, correlationId }) => {
    const includeAllStatuses = url.searchParams.get("status") === "all";
    if (url.searchParams.has("ids")) {
      const parsed = parseBody(ArtworkIdsQuerySchema, { ids: url.searchParams.get("ids") });
      if (!parsed.success) return validationError(response, correlationId, parsed);
      const found = await listPersistedArtworksByIds(parsed.data.ids, { includeAllStatuses });
      return writeServiceJson(response, 200, { items: await withSale(found, url) }, correlationId);
    }
    const narrow = parseBody(ArtworkListQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!narrow.success) return validationError(response, correlationId, narrow);
    const items = await listPersistedArtworks({ includeAllStatuses, limit: narrow.data.limit, availability: narrow.data.availability, styles: narrow.data.style });
    return writeServiceJson(response, 200, { items: await withSale(items, url) }, correlationId);
  },
  "GET /v1/artist-artwork/verification-counts": async ({ response, correlationId }) => {
    return writeServiceJson(response, 200, await countVerificationStatuses(), correlationId);
  },
  "GET /v1/artist-artwork/artworks/admin": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AdminArtworksQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const result = await listPersistedArtworksForAdmin(parsed.data);
    return writeServiceJson(response, 200, result, correlationId);
  },
  "GET /v1/artist-artwork/artist/artwork-ids": async ({ url, response, correlationId }) => {
    const parsed = parseBody(ArtistIdQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    return writeServiceJson(response, 200, { ids: await listPersistedArtistArtworkIds(parsed.data.artistId) }, correlationId);
  },
  "GET /v1/artist-artwork/artist/artworks": async ({ url, response, correlationId }) => {
    const parsed = parseBody(ArtistArtworkListQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const { artistId, ...options } = parsed.data;
    const result = await listPersistedArtistArtworks(artistId, options);
    return writeServiceJson(response, 200, result, correlationId);
  },
  // Registered before ":id" so "ai-labelled" is not taken for an artwork id.
  "GET /v1/artist-artwork/artworks/ai-labelled": async ({ url, response, correlationId }) => {
    const items = await listAiLabelledArtworks({ autoGalleryOnly: url.searchParams.get("autoGallery") === "1", scope: url.searchParams.get("scope") === "all" ? "all" : "hangable" });
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  // Internal only (the Gateway checks ownership for a dispute, admin for a decision); a work that is not in the
  // required state answers 409 instead of silently changing.
  "POST /v1/artist-artwork/artworks/:id/ai-status": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ArtworkAiStatusRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const result = await setPersistedAiStatus(url.pathname.split("/")[4] ?? "", parsed.data, correlationId);
    if ("artwork" in result) return writeServiceJson(response, 200, result.artwork, correlationId);
    return result.error === "NOT_FOUND"
      ? writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artwork not found", correlationId, retryable: false })
      : writeServiceError(response, 409, { code: "CONFLICT", message: "This work is not in a state that allows that decision", correlationId, retryable: false });
  },
  "GET /v1/artist-artwork/artworks/:id": async ({ url, response, correlationId }) => {
    const artwork = await findPersistedArtwork(url.pathname.split("/").pop() ?? "");
    return artwork ? writeServiceJson(response, 200, (await withSale([artwork], url))[0], correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artwork not found", correlationId, retryable: false });
  },
  "GET /v1/artist-artwork/pricing": async ({ response, correlationId }) => writeServiceJson(response, 200, await getPricingOverview(), correlationId),
  "GET /v1/artist-artwork/pricing/active": async ({ response, correlationId }) => {
    const sale = await getSaleSettings();
    return writeServiceJson(response, 200, { sale: isSaleActive(sale, new Date()) ? sale : null }, correlationId);
  },
  "PUT /v1/artist-artwork/pricing": async ({ request, response, correlationId }) => {
    const { actor, ...settings } = ((await readJson(request)) ?? {}) as Record<string, unknown>;
    const parsed = parseBody(PricingSettingsUpdateSchema, settings);
    if (!parsed.success) return validationError(response, correlationId, parsed);
    if (parsed.data.enabled && Date.parse(parsed.data.endsAt) <= Date.now()) {
      return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "A sale that has already ended can only be saved as off", correlationId, field: "endsAt", retryable: false });
    }
    await saveSaleSettings(parsed.data, typeof actor === "string" && actor ? actor : "admin");
    return writeServiceJson(response, 200, await getPricingOverview(), correlationId);
  },
  "GET /v1/artist-artwork/artists/artwork-counts": async ({ url, response, correlationId }) => {
    const parsed = parseBody(AccountUserIdsQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    return writeServiceJson(response, 200, { items: await countArtworksByArtist(parsed.data.ids) }, correlationId);
  },
  "GET /v1/artist-artwork/artists": async ({ url, response, correlationId }) => {
    const includeAllStatuses = url.searchParams.get("status") === "all";
    return writeServiceJson(response, 200, { items: await listPersistedArtists({ includeAllStatuses }) }, correlationId);
  },
  "GET /v1/artist-artwork/artists/by-user/:userId": async ({ url, response, correlationId }) => {
    const artist = await findPersistedArtistByUserId(url.pathname.split("/").pop() ?? "");
    return artist ? writeServiceJson(response, 200, artist, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "No artist profile for this user", correlationId, retryable: false });
  },
  "PATCH /v1/artist-artwork/artists/by-user/:userId/suspension": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ArtistSuspensionRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const found = await setArtistSuspendedByUser(url.pathname.split("/")[5] ?? "", parsed.data.suspended);
    return found ? writeServiceJson(response, 200, { ok: true }, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "No artist profile for this user", correlationId, retryable: false });
  },
  "POST /v1/artist-artwork/artists/by-user/:userId": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(EnsureArtistProfileRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const userId = url.pathname.split("/").pop() ?? "";
    const { artist, created } = await ensureArtistProfile(userId, parsed.data.displayName);
    if (created) void notifyAdmin({ type: "ArtistSignedUp", title: "New artist signed up", body: artist.displayName, link: "/admin/artists/pending" });
    return writeServiceJson(response, 200, artist, correlationId);
  },
  "GET /v1/artist-artwork/artists/:id": async ({ url, response, correlationId }) => {
    const artist = await findPersistedArtist(url.pathname.split("/").pop() ?? "");
    return artist ? writeServiceJson(response, 200, artist, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artist not found", correlationId, retryable: false });
  },
  "PATCH /v1/artist-artwork/artists/:id": async ({ request, url, response, correlationId }) => {
    if (!authorizeArtist({ request, response, correlationId })) return;
    const parsed = parseBody(ArtistProfileUpdateRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    if (!authorizeArtist({ request, response, correlationId }, url.pathname.split("/").pop())) return;
    const artist = await updatePersistedArtistProfile(url.pathname.split("/").pop() ?? "", parsed.data, correlationId);
    return artist ? writeServiceJson(response, 200, artist, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artist not found", correlationId, retryable: false });
  },
  "POST /v1/artist-artwork/artists/:id/resubmit": async ({ request, url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    if (!authorizeArtist({ request, response, correlationId }, id)) return;
    const parsed = parseBody(ArtistResubmitRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const result = await resubmitPersistedArtist(id, parsed.data.message);
    if ("error" in result) {
      return result.error === "NOT_FOUND"
        ? writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artist not found", correlationId, retryable: false })
        : writeServiceError(response, 409, { code: "NOT_REJECTED", message: "Only a rejected profile can be resubmitted", correlationId, retryable: false });
    }
    void notifyAdmin({ type: "ArtistResubmitted", title: "Artist resubmitted their profile", body: `${result.artist.displayName}: ${result.artist.resubmissionMessage ?? ""}`.slice(0, 300), link: "/admin/artists/pending" });
    return writeServiceJson(response, 200, result.artist, correlationId);
  },
  "DELETE /v1/artist-artwork/artworks/:id": async ({ url, response, correlationId }) => {
    const outcome = await deletePersistedArtwork(url.pathname.split("/")[4] ?? "");
    if (outcome === "deleted") return writeServiceJson(response, 200, { deleted: true }, correlationId);
    return outcome === "not-found"
      ? writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artwork not found", correlationId, retryable: false })
      : writeServiceError(response, 409, { code: "RESERVED", message: "The artwork is reserved or sold and cannot be deleted", correlationId, retryable: false });
  },
  "PATCH /v1/artist-artwork/artworks/:id/verification": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ArtworkArtistVerificationRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const id = url.pathname.split("/")[4] ?? "";
    const artwork = await updatePersistedArtworkVerification(id, parsed.data, correlationId);
    return artwork ? writeServiceJson(response, 200, artwork, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artwork not found", correlationId, retryable: false });
  },
  "PATCH /v1/artist-artwork/artists/:id/verification": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ArtworkArtistVerificationRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const id = url.pathname.split("/")[4] ?? "";
    const artist = await updatePersistedArtistVerification(id, parsed.data, correlationId);
    return artist ? writeServiceJson(response, 200, artist, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artist not found", correlationId, retryable: false });
  },
  "PATCH /v1/artist-artwork/artworks/:id/availability": async ({ request, url, response, correlationId }) => {
    const parsed = parseBody(ArtworkAvailabilityRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const updated = await updatePersistedAvailability(url.pathname.split("/")[4] ?? "", parsed.data.availability, correlationId);
    return updated ? writeServiceJson(response, 200, { availability: parsed.data.availability }, correlationId) : writeServiceError(response, 409, { code: "CONFLICT", message: "Artwork is no longer available", correlationId, retryable: false });
  },
  "POST /v1/artist-artwork/artworks": async ({ request, response, correlationId }) => {
    if (!authorizeArtist({ request, response, correlationId })) return;
    const parsed = parseBody(ArtworkCreateRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    if (!authorizeArtist({ request, response, correlationId }, parsed.data.artistId)) return;
    const artwork = await createPersistedArtwork(parsed.data, correlationId);
    return artwork
      ? writeServiceJson(response, 201, artwork, correlationId)
      : writeServiceError(response, 403, { code: "FORBIDDEN", message: "Your artist profile must be verified before you can list artwork", correlationId, retryable: false });
  },
  "PATCH /v1/artist-artwork/artworks/:id": async ({ request, url, response, correlationId }) => {
    if (!authorizeArtist({ request, response, correlationId })) return;
    const parsed = parseBody(ArtworkUpdateRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const existing = await findPersistedArtwork(url.pathname.split("/").pop() ?? "");
    if (!existing) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artwork not found", correlationId, retryable: false });
    if (!authorizeArtist({ request, response, correlationId }, existing.artistId)) return;
    if (parsed.data.creationMethod === "ai_generated") {
      if (!(parsed.data.aiPrompt ?? existing.aiPrompt)?.trim()) return validationError(response, correlationId, { code: "VALIDATION_ERROR", message: "Tell us the prompt you used", field: "aiPrompt" });
      if (!(parsed.data.aiTool ?? existing.aiTool)?.trim()) return validationError(response, correlationId, { code: "VALIDATION_ERROR", message: "Tell us which AI tool made this image", field: "aiTool" });
    }
    const artwork = await updatePersistedArtwork(url.pathname.split("/").pop() ?? "", parsed.data, correlationId);
    return artwork ? writeServiceJson(response, 200, artwork, correlationId) : writeServiceError(response, 404, { code: "NOT_FOUND", message: "Artwork not found", correlationId, retryable: false });
  },
  "POST /v1/artist-artwork/reservations": async ({ request, response, correlationId }) => {
    const parsed = parseBody(CreateReservationRequestSchema, await readJson(request));
    if (!parsed.success) return validationError(response, correlationId, parsed);
    const reservation = await reserveArtwork(parsed.data.artworkId, parsed.data.buyerId, correlationId);
    return reservation ? writeServiceJson(response, 201, reservation, correlationId) : writeServiceError(response, 409, { code: "CONFLICT", message: "Artwork is no longer available", correlationId, retryable: false });
  },
  "POST /v1/artist-artwork/reservations/:id/commit": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    const committed = await commitReservation(id, correlationId);
    return committed ? writeServiceJson(response, 200, { committed: true }, correlationId) : writeServiceError(response, 409, { code: "CONFLICT", message: "Reservation is no longer valid", correlationId, retryable: false });
  },
  "POST /v1/artist-artwork/reservations/:id/release": async ({ url, response, correlationId }) => {
    const id = url.pathname.split("/")[4] ?? "";
    await releaseReservation(id, correlationId);
    return writeServiceJson(response, 200, { released: true }, correlationId);
  },
};

async function ready() {
  const database = (await ping()) ? ("ok" as const) : ("unavailable" as const);
  return { status: database, dependencies: { database } };
}

createServiceServer({ name: "artist-artwork", version: "v1", port: getPort("ARTIST_ARTWORK_PORT", 4103), health, ready, routes, internalToken: process.env.ATELIER_INTERNAL_SERVICE_TOKEN }).listen(getPort("ARTIST_ARTWORK_PORT", 4103));

if (process.env.EVENT_BROKER_URL) {
  runOutboxPublisher({
    schema: "artist_artwork",
    brokerUrl: process.env.EVENT_BROKER_URL,
    exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1",
    producer: "artist-artwork",
  });
}

/**
 * Consumes Verification's own ArtworkVerified.v1/ArtistVerified.v1 events
 * (Phase 5, G-22) instead of being PATCHed synchronously — this is what
 * lets Verification persist its decision durably without waiting on this
 * service, and lets a broker/consumer outage retry indefinitely rather
 * than dropping the decision's projection update. Reuses the same
 * correlationId as the triggering event for end-to-end traceability, and
 * calls the same update functions the PATCH routes above still expose, so
 * a re-delivered event is just a repeat of the same idempotent UPDATE.
 */
/**
 * Best-effort: a verified artwork is "published" to the artist's followers.
 * Recommendation dedupes on the artwork id, so a re-delivered event is harmless,
 * and a Recommendation outage must never fail the verification projection.
 */
async function notifyFollowers(artworkId: string, correlationId?: string): Promise<void> {
  try {
    const artwork = await findPersistedArtwork(artworkId);
    if (!artwork || artwork.verificationStatus !== "verified") return;
    const artist = await findPersistedArtist(artwork.artistId);
    if (!artist) return;
    await requestInternalService("recommendation", "/v1/recommendation/notifications/artwork-published", {
      method: "POST",
      body: { artistId: artist.id, artworkId, title: artwork.title, artistName: artist.displayName },
      correlationId,
    });
  } catch {
    // intentionally swallowed — see above
  }
}

async function handleVerificationEvent(event: ConsumedEvent, client: PoolClient): Promise<void> {
  if (event.type === "ArtworkVerified") {
    const artwork = ArtworkVerifiedPayloadSchema.safeParse(event.payload);
    if (artwork.success) {
      await updatePersistedArtworkVerification(artwork.data.artworkId, artwork.data, event.correlationId, { emitEvent: false, client });
    }
    return;
  }
  if (event.type === "ArtistVerified") {
    const artist = ArtistVerifiedPayloadSchema.safeParse(event.payload);
    if (artist.success) await updatePersistedArtistVerification(artist.data.artistId, artist.data, event.correlationId, { emitEvent: false, client });
  }
}

if (process.env.EVENT_BROKER_URL) {
  consumeEvents({
    brokerUrl: process.env.EVENT_BROKER_URL,
    exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1",
    queue: "atelier.artist-artwork.v1",
    routingKeys: ["artwork.verified", "artist.verified"],
    dedupSchema: "artist_artwork",
    handler: handleVerificationEvent,
    afterCommit: async (event) => {
      if (event.type !== "ArtworkVerified") return;
      const artwork = ArtworkVerifiedPayloadSchema.safeParse(event.payload);
      if (artwork.success && artwork.data.status === "verified") await notifyFollowers(artwork.data.artworkId, event.correlationId);
    },
  }).catch(() => undefined);
}

// Releases any reservation whose lease expired without a commit/release —
// e.g. a buyer's checkout crashed mid-flow. See releaseExpiredReservations.
setInterval(() => { releaseExpiredReservations().catch(() => undefined); }, Number(process.env.RESERVATION_SWEEP_INTERVAL_MS ?? 30_000));
