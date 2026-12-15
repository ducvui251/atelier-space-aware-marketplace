import { readModelAge } from "@atelier/config/telemetry";
import { refreshArtistProfile } from "./infrastructure/artist-profile-refresh.ts";
import { createServiceServer, getPort, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { createLogger } from "@atelier/config/logger";
import { applySale, ArtworkSearchQuerySchema, CollectionsListResponseSchema, isAiLabelled, parseBody, type Artwork } from "@atelier/contracts";
import { ArtworkAiStatusChangedPayloadSchema, ArtworkPublishedPayloadSchema, ArtworkReleasedPayloadSchema, ArtworkReservedPayloadSchema, ArtworkSoldPayloadSchema, ArtworkVerifiedPayloadSchema } from "@atelier/contracts/events";
import { consumeEvents } from "@atelier/events";
import { ping, type PoolClient } from "@atelier/persistence";
import { health } from "./health.ts";
import { pinFirst, rankFirst } from "./domain/pin-first.ts";
import { searchArtworks } from "./domain/search-rules.ts";
import { findCollectionBySlug, listCollectionArtworkIds, listCollections } from "./infrastructure/collections-repository.ts";
import { getActiveSale } from "./infrastructure/active-sale.ts";
import { getFeaturedArtworkIds } from "./infrastructure/explore-featured.ts";
import { listBrowseArtworkOrder, listReadModel, removeReadModelArtwork, upsertReadModelArtwork } from "./infrastructure/read-model-repository.ts";
import { getMoodArtworkIds } from "./infrastructure/mood-artworks.ts";
import { keepMoodOrder } from "./domain/mood-order.ts";
import { createReconciler, lastSuccessfulSync, lockArtworkRefresh, parseAiSnapshot, parseSourceSnapshot } from "./infrastructure/reconciliation.ts";

async function sourceArtworks(): Promise<Artwork[]> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/artworks`, {
    signal: AbortSignal.timeout(15_000),
    headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {},
  });
  if (!response.ok) throw new Error(`Artist artwork service returned ${response.status}`);
  return parseSourceSnapshot(await response.json());
}

async function sourceAiArtworks(): Promise<Artwork[]> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/artworks/ai-labelled`, {
    signal: AbortSignal.timeout(15_000),
    headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {},
  });
  if (!response.ok) throw new Error(`Artist artwork service returned ${response.status}`);
  return parseAiSnapshot(await response.json());
}

async function sourceArtwork(id: string): Promise<Artwork | null> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/artworks/${encodeURIComponent(id)}`, {
    signal: AbortSignal.timeout(15_000),
    headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {},
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Artist artwork service returned ${response.status}`);
  return (await response.json()) as Artwork;
}

let lastSyncAt = 0;
const syncIntervalMs = Number(process.env.CATALOG_SYNC_INTERVAL_MS ?? 60_000);
readModelAge.addCallback((result) => result.observe(lastSyncAt ? (Date.now() - lastSyncAt) / 1000 : 1e9));

const reconcile = createReconciler(sourceArtworks, undefined, syncIntervalMs);
async function runSync(): Promise<void> {
  try {
    await reconcile();
    lastSyncAt = await lastSuccessfulSync();
  } catch (error) {
    logger.error("catalog reconciliation failed", { error: error instanceof Error ? error.message : "unknown error" });
  }
}

const artworkIdPayloadSchemas = [ArtworkPublishedPayloadSchema, ArtworkVerifiedPayloadSchema, ArtworkReservedPayloadSchema, ArtworkReleasedPayloadSchema, ArtworkSoldPayloadSchema, ArtworkAiStatusChangedPayloadSchema];

/**
 * Event-driven fast path: refresh exactly the one artwork the event names,
 * instead of waiting for the next full poll (runSync above, which keeps
 * running on a longer interval as a reconciliation safety net for any
 * event that was missed or never published).
 */
async function handleArtworkEvent(event: { type: string; payload: unknown; correlationId?: string }, client: PoolClient): Promise<void> {
  if (event.type === "ArtistProfileUpdated") {
    await refreshArtistProfile(event.payload, client, event.correlationId);
    return;
  }
  let artworkId: string | undefined;
  for (const schema of artworkIdPayloadSchemas) {
    const parsed = schema.safeParse(event.payload);
    if (parsed.success) { artworkId = parsed.data.artworkId; break; }
  }
  if (!artworkId) return;
  await lockArtworkRefresh(client);
  const artwork = await sourceArtwork(artworkId);
  // The read model is verified-only: an artwork that no longer exists, or
  // whose current status isn't "verified" (rejected, or reset to pending by
  // an artist edit), must be removed rather than upserted.
  if (artwork && artwork.verificationStatus === "verified" && !isAiLabelled(artwork)) await upsertReadModelArtwork(artwork, client);
  else await removeReadModelArtwork(artworkId, client);
}

const logger = createLogger("catalog-discovery");

/** Read model stays at base price; the live sale is applied when answering, so filters and cards agree. */
async function readModelWithSale(): Promise<Artwork[]> {
  const [artworks, sale] = await Promise.all([listReadModel(), getActiveSale()]);
  const now = new Date();
  return sale ? artworks.map((artwork) => applySale(artwork, sale, now)) : artworks;
}

const routes: Record<string, ServiceRouteHandler> = {
  "GET /v1/catalog/artworks": async ({ url, response, correlationId }) => {
    const parsed = parseBody(ArtworkSearchQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    // Explore: exhibition artworks first (stable), applied before slicing so pages stay exact.
    // The featured lookup runs in parallel with the read model so a slow room-preview adds no extra wait.
    const { kind, exploreFirst, inExhibition, page, limit, ...filters } = parsed.data;
    const useBrowseOrder = kind === "human" && exploreFirst && !inExhibition &&
      Object.values(filters).every((value) => value === undefined);
    const [artworks, featuredIds, browseOrder, moodOrder] = await Promise.all([
      // AI-assisted works are for sale, so they sit in the read model, not in the AI-labelled source: the AI tab needs both.
      kind === "ai" ? Promise.all([sourceAiArtworks(), readModelWithSale()]).then((lists) => lists.flat()) : readModelWithSale(),
      exploreFirst || inExhibition ? getFeaturedArtworkIds() : undefined,
      useBrowseOrder ? listBrowseArtworkOrder() : [],
      filters.mood ? getMoodArtworkIds(filters.mood) : undefined,
    ]);
    const found = searchArtworks(artworks, parsed.data);
    // inExhibition keeps only those works (an unreachable room-preview answers none, so the list is empty, not wrong).
    const featuredFirst = !featuredIds ? found : inExhibition ? found.filter((artwork) => featuredIds.has(artwork.id)) : pinFirst(found, featuredIds);
    // A mood keeps only its works, closest fit first (it replaces the other orders; a name that is no mood is ignored).
    const matched = moodOrder ? keepMoodOrder(featuredFirst, moodOrder) : rankFirst(featuredFirst, browseOrder);
    // page/limit are both optional with no default (see ArtworkSearchQuerySchema)
    // specifically so a caller that omits them still gets the full matched
    // list, unchanged from before pagination existed.
    if (page === undefined && limit === undefined) {
      return writeServiceJson(response, 200, { items: matched, total: matched.length }, correlationId);
    }
    const effectivePage = page ?? 1;
    const effectiveLimit = limit ?? 18;
    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / effectiveLimit));
    const start = (effectivePage - 1) * effectiveLimit;
    return writeServiceJson(response, 200, {
      items: matched.slice(start, start + effectiveLimit),
      total,
      page: effectivePage,
      limit: effectiveLimit,
      totalPages,
      hasPreviousPage: effectivePage > 1,
      hasNextPage: effectivePage < totalPages,
    }, correlationId);
  },
  "GET /v1/catalog/collections": async ({ response, correlationId }) => {
    const items = await listCollections();
    const body = { items, total: items.length };
    const validated = CollectionsListResponseSchema.safeParse(body);
    if (!validated.success) {
      // A shape drift between this repository and the documented contract
      // is a bug in this service, not a client error — fail loudly instead
      // of shipping a response the Gateway's contract doesn't expect.
      logger.error("collections response failed its own contract", { correlationId, issues: validated.error.issues });
      return writeServiceError(response, 500, { code: "CONTRACT_VIOLATION", message: "Collections response did not match its contract", correlationId, retryable: false });
    }
    return writeServiceJson(response, 200, validated.data, correlationId);
  },
  "GET /v1/catalog/collections/:slug": async ({ url, response, correlationId }) => {
    const slug = url.pathname.split("/").pop() ?? "";
    const collection = await findCollectionBySlug(slug);
    if (!collection) return writeServiceError(response, 404, { code: "NOT_FOUND", message: "Collection not found", correlationId, retryable: false });
    const itemIds = await listCollectionArtworkIds(collection.id);
    const byId = new Map((await readModelWithSale()).map((artwork) => [artwork.id, artwork]));
    // Preserves collection_items.sort_order (the curated order); an id with
    // no read-model match (artwork since unverified/removed) is dropped
    // rather than surfaced as a broken card.
    const artworks = itemIds.map((id) => byId.get(id)).filter((artwork): artwork is Artwork => artwork !== undefined);
    return writeServiceJson(response, 200, { collection, artworks }, correlationId);
  },
};

async function ready() {
  const database = (await ping()) ? ("ok" as const) : ("unavailable" as const);
  let sharedSyncAt = 0;
  if (database === "ok") {
    try { sharedSyncAt = await lastSuccessfulSync(); lastSyncAt = sharedSyncAt; } catch { /* Readiness reports the missing sync dependency below. */ }
  }
  const readModelSync = sharedSyncAt && Date.now() - sharedSyncAt <= syncIntervalMs * 2 + 15_000 ? ("ok" as const) : ("unavailable" as const);
  const status = database === "ok" && readModelSync === "ok" ? ("ok" as const) : ("unavailable" as const);
  return { status, dependencies: { database, "read-model-sync": readModelSync } };
}

const server = createServiceServer({ name: "catalog-discovery", version: "v1", port: getPort("CATALOG_DISCOVERY_PORT", 4102), health, ready, routes, internalToken: process.env.ATELIER_INTERNAL_SERVICE_TOKEN });

// Events (below) keep the read model fresh within one publish/consume round
// trip. This poll stays on as a reconciliation safety net — e.g. for an
// event published before this consumer ever ran, or the rare double
// failure of both the outbox retry loop and a redelivery.
function scheduleSync(): void {
  runSync().finally(() => setTimeout(scheduleSync, syncIntervalMs));
}
scheduleSync();

if (process.env.EVENT_BROKER_URL) {
  consumeEvents({
    brokerUrl: process.env.EVENT_BROKER_URL,
    exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1",
    queue: "atelier.catalog-discovery.v1",
    routingKeys: ["artwork.published", "artwork.resubmitted", "artwork.verified", "artwork.reserved", "artwork.released", "artwork.sold", "artwork.ai.status.changed", "artist.profile.updated"],
    dedupSchema: "catalog_discovery",
    handler: handleArtworkEvent,
  }).catch(() => undefined);
}

server.listen(getPort("CATALOG_DISCOVERY_PORT", 4102));
