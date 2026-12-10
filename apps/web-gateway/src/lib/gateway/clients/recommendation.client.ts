import type { Artwork, ArtistFollowers, ArtistArtworkViews, ArtworkViewLog, ArtistAudience, ArtworkSaveCount, TopViewed } from "@atelier/contracts";
import { requestService } from "../http-client";

export function getArtistAudience(artistId: string, periodDays: number, timeoutMs: number, correlationId?: string) {
  return requestService<ArtistAudience>("recommendation", `/v1/recommendation/artist-audience?artistId=${encodeURIComponent(artistId)}&periodDays=${periodDays}`, { timeoutMs, correlationId });
}

export function getArtistSaves(artistId: string, timeoutMs: number, correlationId?: string) {
  return requestService<{ items: ArtworkSaveCount[]; total: number }>("recommendation", `/v1/recommendation/artist-saves?artistId=${encodeURIComponent(artistId)}`, { timeoutMs, correlationId });
}

export function getArtistViews(artistId: string, query: { from: string; to: string }, timeoutMs: number, correlationId?: string) {
  const params = new URLSearchParams({ artistId, from: query.from, to: query.to });
  return requestService<ArtistArtworkViews>("recommendation", `/v1/recommendation/artist-views?${params}`, { timeoutMs, correlationId });
}

export function getTopViewed(days: number, limit: number, timeoutMs: number, correlationId?: string) {
  const params = new URLSearchParams({ days: String(days), limit: String(limit) });
  return requestService<TopViewed>("recommendation", `/v1/recommendation/top-viewed?${params}`, { timeoutMs, correlationId });
}

export function getArtworkViewLog(artistId: string, artworkId: string, query: { from: string; to: string }, timeoutMs: number, correlationId?: string) {
  const params = new URLSearchParams({ artistId, artworkId, from: query.from, to: query.to });
  return requestService<ArtworkViewLog>("recommendation", `/v1/recommendation/artist-view-log?${params}`, { timeoutMs, correlationId });
}

export function getArtistFollowers(artistId: string, query: { from: string; to: string }, timeoutMs: number, correlationId?: string) {
  const params = new URLSearchParams({ artistId, from: query.from, to: query.to });
  return requestService<ArtistFollowers>("recommendation", `/v1/recommendation/artist-followers?${params}`, { timeoutMs, correlationId });
}

export function getAccountNames(ids: string[], timeoutMs: number, correlationId?: string) {
  return requestService<{ items: { id: string; fullName: string }[] }>("account", `/v1/account/users/names?ids=${ids.map(encodeURIComponent).join(",")}`, { timeoutMs, correlationId });
}

export function recordArtworkView(input: { artworkId: string; viewedOn: string; viewerHash: string }, timeoutMs: number, correlationId?: string) {
  return requestService<{ recorded: boolean }>("recommendation", "/v1/recommendation/artwork-views", { method: "POST", body: input, timeoutMs, correlationId });
}

export async function getNetworkRecommendations(buyerId: string | null) {
  const query = buyerId ? `?buyerId=${encodeURIComponent(buyerId)}` : "";
  return requestService<{ items: unknown[]; reason: "personalized" | "curated" }>("recommendation", `/v1/recommendation/recommendations${query}`);
}

/** How many related works an artwork page shows: two rows of three. */
export const RELATED_COUNT = 6;

/** Optional section of a public page, so it gives up quickly. */
/** Works of the same kind (shared artwork type, movement or subject, closest in look first). */
export async function getSimilarArtworks(artworkId: string, limit = RELATED_COUNT) {
  return requestService<{ items: Artwork[] }>("recommendation", `/v1/recommendation/similar?artworkId=${encodeURIComponent(artworkId)}&limit=${limit}`, { timeoutMs: 2500 });
}

export async function getNetworkFollows(buyerId: string) {
  return requestService<{ artistIds: string[]; total: number }>("recommendation", `/v1/recommendation/follows?buyerId=${encodeURIComponent(buyerId)}`);
}

export async function getNetworkSaved(buyerId: string) {
  return requestService<{ items: unknown[]; total: number }>("recommendation", `/v1/recommendation/saved?buyerId=${encodeURIComponent(buyerId)}`, { timeoutMs: 5000 });
}

export async function toggleNetworkSaved(buyerId: string, artworkId: string) {
  return requestService<{ saved: boolean }>("recommendation", "/v1/recommendation/saved", { method: "POST", body: { buyerId, artworkId } });
}

export async function toggleNetworkFollow(buyerId: string, artistId: string) {
  return requestService<{ following: boolean }>("recommendation", "/v1/recommendation/follows", { method: "POST", body: { buyerId, artistId } });
}

export type NotificationRecipient = { recipientKind: "artist" | "buyer"; recipientId: string };

export function listUserNotifications(who: NotificationRecipient, timeoutMs: number, correlationId?: string) {
  const params = new URLSearchParams(who);
  return requestService<{ items: { id: string; type: string; data: Record<string, unknown>; readAt: string | null; createdAt: string }[] }>(
    "recommendation", `/v1/recommendation/notifications?${params}`, { timeoutMs, correlationId },
  );
}

/** Omit `id` to mark everything read. */
export function markUserNotificationsRead(who: NotificationRecipient, id: string | undefined, timeoutMs: number, correlationId?: string) {
  return requestService<{ ok: boolean }>("recommendation", "/v1/recommendation/notifications/read", { method: "POST", body: { ...who, ...(id ? { id } : {}) }, timeoutMs, correlationId });
}
