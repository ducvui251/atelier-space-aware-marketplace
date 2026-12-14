import { createServiceServer, getPort, readJson, writeServiceError, writeServiceJson, type ServiceRouteHandler } from "@atelier/config/http";
import { requestInternalService } from "@atelier/config/service-client";
import { consumeEvents } from "@atelier/events";
import { query } from "@atelier/persistence";
import { MOODS, MoodArtworksQuerySchema, MoodArtworksResponseSchema, MoodSummaryResponseSchema, PickedForYouRequestSchema, PickedForYouResponseSchema, type TasteSignal } from "@atelier/contracts";
import { SimilarArtworksQuerySchema, ArtistArtworkViewsQuerySchema, ArtistArtworkViewsResponseSchema, ArtworkViewLogQuerySchema, ArtworkViewLogResponseSchema, TopViewedQuerySchema, TopViewedResponseSchema, ArtistFollowersQuerySchema, ArtistFollowersResponseSchema, ArtworkPublishedNotifyRequestSchema, ComplaintResolvedNotifyRequestSchema, NotificationListResponseSchema, NotificationReadRequestSchema, NotificationRecipientSchema, ArtistAudienceQuerySchema, ArtworkViewRequestSchema, RecordArtworkViewResponseSchema, ToggleFollowRequestSchema, ToggleSavedRequestSchema, parseBody, type Artwork } from "@atelier/contracts";
import { ping } from "@atelier/persistence";
import { health } from "./health.ts";
import { exhibitionNotificationFor } from "./exhibition-notifications.ts";
import { ARTIST_VIEWS_LIMIT, buildArtistViewsResponse } from "./artist-views.ts";
import { getRecommendations } from "./application/recommendations.ts";
import { startEmbeddingSync } from "./application/embedding-sync.ts";
import { visualAffinity } from "./domain/similarity.ts";
import { rankSameKind } from "./domain/same-kind.ts";
import { rankByMood, tagMoods, type MoodTags } from "./domain/moods.ts";
import { pickForYou } from "./domain/picked-for-you.ts";
import { listEmbeddedImages, loadEmbeddings, saveEmbedding } from "./infrastructure/embedding-repository.ts";
import { getArtistArtworkSaves, getRecentlyViewedArtworks, getArtworkViewTotals, getArtworkViewLog, getTopViewedArtworks, getArtistFollowers, listNotifications, markNotificationsRead, notifyFollowersOfArtwork, notifyComplaintResolved, getArtistAudience, getSignals, listFollowedArtistIds, listSavedArtworkIds, recordArtworkView, toggleFollow, toggleSaved } from "./infrastructure/recommendation-repository.ts";

async function sourceArtworks(): Promise<Artwork[]> {
  const baseUrl = process.env.ARTIST_ARTWORK_SERVICE_URL ?? "http://localhost:4103";
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/v1/artist-artwork/artworks?pricing=effective`, {
    headers: process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {},
  });
  if (!response.ok) throw new Error(`Artist artwork service returned ${response.status}`);
  return ((await response.json()) as { items?: Artwork[] }).items ?? [];
}

// Moods are worked out from all the picture vectors (thousands of them), which takes seconds: too slow to do inside a
// request (the home page gives up after 2.5 s). So they are built when the service starts and rebuilt in the background
// every few minutes; requests always get the latest finished result and never wait, except before the very first one.
const MOOD_REFRESH_MS = 4 * 60 * 1000;
const forSale = (artwork: Artwork) => artwork.availability === "available" && artwork.verificationStatus === "verified";
let moodState: { tags: Map<string, MoodTags>; summary: unknown } | undefined;
let moodBuild: Promise<NonNullable<typeof moodState>> | undefined;

function rebuildMoods(): Promise<NonNullable<typeof moodState>> {
  moodBuild ??= (async () => {
    const [vectors, artworks] = await Promise.all([loadEmbeddings(), sourceArtworks()]);
    const tags = tagMoods(vectors);
    const open = new Set(artworks.filter(forSale).map((artwork) => artwork.id));
    const items = MOODS.map(({ slug }) => {
      const ids = rankByMood(tags, slug, (id) => open.has(id));
      return { mood: slug, count: ids.length, coverArtworkId: ids[0] ?? null };
    });
    moodState = { tags, summary: MoodSummaryResponseSchema.parse({ items }) };
    return moodState;
  })().finally(() => { moodBuild = undefined; });
  return moodBuild;
}

/** The latest moods, built on first use if the start-up build has not finished (or failed). */
async function currentMoods(): Promise<NonNullable<typeof moodState>> {
  return moodState ?? rebuildMoods();
}
async function loadMoodTags(): Promise<Map<string, MoodTags>> {
  return (await currentMoods()).tags;
}

const routes: Record<string, ServiceRouteHandler> = {
  "GET /v1/recommendation/moods": async ({ response, correlationId }) => {
    return writeServiceJson(response, 200, (await currentMoods()).summary, correlationId);
  },
  "GET /v1/recommendation/mood-artworks": async ({ url, response, correlationId }) => {
    const parsed = parseBody(MoodArtworksQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const artworkIds = rankByMood(await loadMoodTags(), parsed.data.mood);
    return writeServiceJson(response, 200, MoodArtworksResponseSchema.parse({ artworkIds }), correlationId);
  },
  "POST /v1/recommendation/picked": async ({ request, response, correlationId }) => {
    const parsed = parseBody(PickedForYouRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { buyerId, signals, limit } = parsed.data;
    // A signed-in buyer's saved works count as saves even when this browser never saw them being saved.
    const saved = buyerId ? await listSavedArtworkIds(buyerId) : [];
    const known = new Set(signals.flatMap((signal) => (signal.kind === "save" ? [signal.artworkId] : [])));
    const all: TasteSignal[] = [...signals, ...saved.filter((id) => !known.has(id)).map((artworkId) => ({ kind: "save" as const, artworkId }))];
    if (all.length === 0) return writeServiceJson(response, 200, { items: [], basis: null }, correlationId);
    const [artworks, tags, top] = await Promise.all([
      sourceArtworks(),
      loadMoodTags().catch(() => new Map<string, MoodTags>()),
      getTopViewedArtworks(30, 50).catch(() => []),
    ]);
    const popularity = new Map(top.map((item, index) => [item.artworkId, 1 - index / top.length]));
    const result = pickForYou({ artworks, tags, signals: all, popularity, limit });
    return writeServiceJson(response, 200, PickedForYouResponseSchema.parse(result), correlationId);
  },
  "GET /v1/recommendation/recommendations": async ({ url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    const signals = buyerId ? await getSignals(buyerId) : { savedArtworkIds: new Set<string>(), followedArtistIds: new Set<string>() };
    // Optional signal: ranking by tags still works when the vectors cannot be read.
    const affinity = signals.savedArtworkIds.size ? await loadEmbeddings().then((vectors) => visualAffinity(vectors, signals.savedArtworkIds), () => undefined) : undefined;
    return writeServiceJson(response, 200, getRecommendations({ artworks: await sourceArtworks(), ...signals, visualAffinity: affinity }), correlationId);
  },
  "GET /v1/recommendation/similar": async ({ url, response, correlationId }) => {
    const parsed = parseBody(SimilarArtworksQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { artworkId, limit } = parsed.data;
    const artworks = await sourceArtworks();
    const target = artworks.find((artwork) => artwork.id === artworkId);
    if (!target) return writeServiceJson(response, 200, { items: [] }, correlationId);
    // Optional signal: the same kind of work is still found by its styles when the vectors cannot be read.
    const embeddings = await loadEmbeddings().catch(() => undefined);
    return writeServiceJson(response, 200, { items: rankSameKind(target, artworks, embeddings, limit) }, correlationId);
  },
  "GET /v1/recommendation/saved": async ({ url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    if (!buyerId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "buyerId is required", correlationId, field: "buyerId", retryable: false });
    const ids = new Set(await listSavedArtworkIds(buyerId));
    const items = (await sourceArtworks()).filter((artwork) => ids.has(artwork.id));
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "POST /v1/recommendation/saved": async ({ request, response, correlationId }) => {
    const parsed = parseBody(ToggleSavedRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { saved: await toggleSaved(parsed.data.buyerId, parsed.data.artworkId) }, correlationId);
  },
  "GET /v1/recommendation/follows": async ({ url, response, correlationId }) => {
    const buyerId = url.searchParams.get("buyerId");
    if (!buyerId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "buyerId is required", correlationId, field: "buyerId", retryable: false });
    const artistIds = await listFollowedArtistIds(buyerId);
    return writeServiceJson(response, 200, { artistIds, total: artistIds.length }, correlationId);
  },
  "POST /v1/recommendation/follows": async ({ request, response, correlationId }) => {
    const parsed = parseBody(ToggleFollowRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { following: await toggleFollow(parsed.data.buyerId, parsed.data.artistId) }, correlationId);
  },
  "GET /v1/recommendation/artist-audience": async ({ url, response, correlationId }) => {
    const artistId = url.searchParams.get("artistId");
    if (!artistId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "artistId is required", correlationId, field: "artistId", retryable: false });
    const parsed = parseBody(ArtistAudienceQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const audience = await getArtistAudience(artistId, parsed.data.periodDays);
    return writeServiceJson(response, 200, { artistId, periodDays: parsed.data.periodDays, ...audience }, correlationId);
  },
  "GET /v1/recommendation/artist-saves": async ({ url, response, correlationId }) => {
    const artistId = url.searchParams.get("artistId");
    if (!artistId) return writeServiceError(response, 400, { code: "VALIDATION_ERROR", message: "artistId is required", correlationId, field: "artistId", retryable: false });
    const { items: artworks } = await requestInternalService<{ items: { id: string }[] }>(
      "artist-artwork",
      `/v1/artist-artwork/artist/artworks?artistId=${encodeURIComponent(artistId)}`,
      { correlationId },
    );
    const items = await getArtistArtworkSaves(artworks.map((a) => a.id));
    return writeServiceJson(response, 200, { items, total: items.length }, correlationId);
  },
  "POST /v1/recommendation/artwork-views": async ({ request, response, correlationId }) => {
    const parsed = parseBody(ArtworkViewRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const recorded = await recordArtworkView(parsed.data);
    return writeServiceJson(response, 200, RecordArtworkViewResponseSchema.parse({ recorded }), correlationId);
  },
  "GET /v1/recommendation/artist-views": async ({ url, response, correlationId }) => {
    const parsed = parseBody(ArtistArtworkViewsQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { artistId, from, to } = parsed.data;
    // Ids only: loading every artwork of a 900-artwork artist just to count views is what filled the VPS memory.
    const { ids } = await requestInternalService<{ ids: string[] }>("artist-artwork", `/v1/artist-artwork/artist/artwork-ids?artistId=${encodeURIComponent(artistId)}`, { correlationId });
    const [recent, totals] = await Promise.all([getRecentlyViewedArtworks(ids, from, to, ARTIST_VIEWS_LIMIT), getArtworkViewTotals(ids, from, to)]);
    const result = buildArtistViewsResponse({ artistId, from, to, recent, ...totals });
    return writeServiceJson(response, 200, result, correlationId);
  },
  "GET /v1/recommendation/top-viewed": async ({ url, response, correlationId }) => {
    const parsed = parseBody(TopViewedQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const items = await getTopViewedArtworks(parsed.data.days, parsed.data.limit);
    return writeServiceJson(response, 200, TopViewedResponseSchema.parse({ items }), correlationId);
  },
  "GET /v1/recommendation/notifications": async ({ url, response, correlationId }) => {
    const parsed = parseBody(NotificationRecipientSchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const items = await listNotifications(parsed.data.recipientKind, parsed.data.recipientId);
    return writeServiceJson(response, 200, NotificationListResponseSchema.parse({ items }), correlationId);
  },
  "POST /v1/recommendation/notifications/read": async ({ request, response, correlationId }) => {
    const parsed = parseBody(NotificationReadRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    await markNotificationsRead(parsed.data.recipientKind, parsed.data.recipientId, parsed.data.id);
    return writeServiceJson(response, 200, { ok: true }, correlationId);
  },
  "POST /v1/recommendation/notifications/artwork-published": async ({ request, response, correlationId }) => {
    const parsed = parseBody(ArtworkPublishedNotifyRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { notified: await notifyFollowersOfArtwork(parsed.data) }, correlationId);
  },
  "POST /v1/recommendation/notifications/complaint-resolved": async ({ request, response, correlationId }) => {
    const parsed = parseBody(ComplaintResolvedNotifyRequestSchema, await readJson(request));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    return writeServiceJson(response, 200, { notified: await notifyComplaintResolved(parsed.data) }, correlationId);
  },
  "GET /v1/recommendation/artist-followers": async ({ url, response, correlationId }) => {
    const parsed = parseBody(ArtistFollowersQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { artistId, from, to } = parsed.data;
    return writeServiceJson(response, 200, ArtistFollowersResponseSchema.parse({ artistId, ...(await getArtistFollowers(artistId, from, to)) }), correlationId);
  },
  "GET /v1/recommendation/artist-view-log": async ({ url, response, correlationId }) => {
    const parsed = parseBody(ArtworkViewLogQuerySchema, Object.fromEntries(url.searchParams.entries()));
    if (!parsed.success) return writeServiceError(response, 400, { code: parsed.code, message: parsed.message, correlationId, field: parsed.field, retryable: false });
    const { artistId, artworkId, from, to } = parsed.data;
    const { items: artworks } = await requestInternalService<{ items: { id: string }[] }>(
      "artist-artwork",
      `/v1/artist-artwork/artist/artworks?artistId=${encodeURIComponent(artistId)}`,
      { correlationId },
    );
    // An artist may only read the log of their own artworks.
    if (!artworks.some((artwork) => artwork.id === artworkId)) return writeServiceError(response, 403, { code: "forbidden", message: "Artwork does not belong to this artist", correlationId, retryable: false });
    const log = await getArtworkViewLog(artworkId, from, to);
    return writeServiceJson(response, 200, ArtworkViewLogResponseSchema.parse({ artworkId, ...log }), correlationId);
  },
};

async function ready() {
  const database = (await ping()) ? ("ok" as const) : ("unavailable" as const);
  return { status: database, dependencies: { database } };
}

// Build the moods now, then keep them fresh; a failed build (database or artwork service not up yet) is retried next time.
const refreshMoods = () => void rebuildMoods().catch((error: unknown) => console.error("Mood build failed", error));
refreshMoods();
setInterval(refreshMoods, MOOD_REFRESH_MS).unref();
createServiceServer({ name: "recommendation", version: "v1", port: getPort("RECOMMENDATION_PORT", 4105), health, ready, routes, internalToken: process.env.ATELIER_INTERNAL_SERVICE_TOKEN }).listen(getPort("RECOMMENDATION_PORT", 4105));
// Look-alike vectors are optional: without these two settings the service ranks by tags alone.
if (process.env.EMBEDDING_SERVICE_URL && process.env.IMAGE_BASE_URL) startEmbeddingSync(
  { artworks: sourceArtworks, embedded: listEmbeddedImages, save: saveEmbedding, aiUrl: process.env.EMBEDDING_SERVICE_URL, imageBaseUrl: process.env.IMAGE_BASE_URL },
  Number(process.env.EMBEDDING_SYNC_INTERVAL_MS ?? 600_000),
);
if (process.env.EVENT_BROKER_URL) consumeEvents({
  brokerUrl: process.env.EVENT_BROKER_URL,
  exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1",
  queue: "atelier.recommendation.exhibitions.v1",
  routingKeys: ["exhibition.artwork.removed", "exhibition.invited", "exhibition.invite.responded", "exhibition.member.removed", "exhibition.filled"],
  dedupSchema: "recommendation",
  handler: async (event, client) => {
    const notification = exhibitionNotificationFor(event);
    if (!notification) return;
    await query(`insert into recommendation.notifications(recipient_kind,recipient_id,type,data,dedupe_key) values('artist',$1::uuid,$2,$3::jsonb,$4) on conflict do nothing`, [notification.recipientId, notification.type, JSON.stringify(event.payload), event.id], client);
  },
}).catch(() => undefined);
