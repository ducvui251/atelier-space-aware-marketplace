import type { Actor } from "@atelier/config/principal";
import { type Artist, type Artwork, type ArtworkSearchQuery } from "@atelier/contracts";
import { requestService, ServiceClientError } from "../http-client";

interface ListResponse<T> { items: T[]; total: number; }
export async function listPremadeArtworks(): Promise<{ sourceKey: string; artwork: Artwork | null }[]> {
  const result = await requestService<{ items: { sourceKey: string; artwork: Artwork | null }[] }>("artist-artwork", "/v1/artist-artwork/imports/premade");
  return result.items;
}
interface PagedListResponse<T> extends ListResponse<T> {
  page?: number;
  limit?: number;
  totalPages?: number;
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
}

/** Public reads: prices include any live storewide sale. Pass options to read a handful instead of the whole catalog. */
export async function listArtworks(options: { limit?: number; availability?: Artwork["availability"]; style?: string[] } = {}): Promise<Artwork[]> {
  const params = new URLSearchParams({ pricing: "effective" });
  if (options.limit) params.set("limit", String(options.limit));
  if (options.availability) params.set("availability", options.availability);
  if (options.style?.length) params.set("style", options.style.join(","));
  const result = await requestService<ListResponse<Artwork>>("artist-artwork", `/v1/artist-artwork/artworks?${params}`);
  return result.items;
}

/** Just these artworks (at most 100), verified only, with the live sale price. */
export async function listArtworksByIds(ids: string[]): Promise<Artwork[]> {
  if (!ids.length) return [];
  const result = await requestService<ListResponse<Artwork>>("artist-artwork", `/v1/artist-artwork/artworks?pricing=effective&ids=${ids.join(",")}`);
  return result.items;
}

/** All persisted statuses; call only from the authenticated admin builder route. */
export async function listAllArtworksForAdmin(): Promise<Artwork[]> {
  const result = await requestService<ListResponse<Artwork>>("artist-artwork", "/v1/artist-artwork/artworks?status=all");
  return result.items;
}

/**
 * The public catalog's actual read path (§3.2/§4.1 of the defect audit):
 * Catalog & Discovery's read model, which is verified-only and kept fresh
 * by events (see catalog-discovery-service). listArtworks() above talks to
 * Artist & Artwork directly and stays in use elsewhere (related-artwork
 * rails, room preview, artist profile) — narrowing every one of those
 * call sites onto Catalog & Discovery is a separate pass, not this one.
 */
export async function searchCatalogArtworks(query: Partial<ArtworkSearchQuery> = {}): Promise<PagedListResponse<Artwork>> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return requestService<PagedListResponse<Artwork>>("catalog-discovery", `/v1/catalog/artworks${qs ? `?${qs}` : ""}`);
}

export async function listFeaturedArtworks(limit = 6): Promise<Artwork[]> {
  return (await listArtworks()).filter((artwork) => artwork.availability === "available").slice(0, limit);
}
/** Base price by default (artist edit and admin flows); pass `pricing: "effective"` for buyer-facing reads. */
export async function findArtwork(id: string, { pricing, ...options }: { timeoutMs?: number; correlationId?: string; pricing?: "effective" } = {}): Promise<Artwork | null> {
  const query = pricing === "effective" ? "?pricing=effective" : "";
  try { return await requestService<Artwork>("artist-artwork", `/v1/artist-artwork/artworks/${encodeURIComponent(id)}${query}`, options); } catch (error) { if (error instanceof ServiceClientError && error.status === 404) return null; throw error; }
}
export async function listArtists(): Promise<Artist[]> {
  const result = await requestService<ListResponse<Artist>>("artist-artwork", "/v1/artist-artwork/artists");
  return result.items;
}
export async function findArtist(id: string): Promise<Artist | null> {
  try { return await requestService<Artist>("artist-artwork", `/v1/artist-artwork/artists/${encodeURIComponent(id)}`); } catch (error) { if (error instanceof ServiceClientError && error.status === 404) return null; throw error; }
}

export async function listArtistArtworks(artistId: string, options: { page?: number; limit?: number; q?: string; status?: "pending" | "verified" | "rejected"; placement?: "in" | "out"; placedIds?: string[]; ai?: "yes"; timeoutMs?: number; correlationId?: string } = {}) {
  const { page, limit, q, status, placement, placedIds, ai, ...requestOptions } = options;
  const params = new URLSearchParams({ artistId });
  if (page !== undefined) params.set("page", String(page));
  if (limit !== undefined) params.set("limit", String(limit));
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (ai) params.set("ai", ai);
  if (placement) {
    params.set("placement", placement);
    params.set("placedIds", (placedIds ?? []).join(","));
  }
  return requestService<PagedListResponse<Artwork>>("artist-artwork", `/v1/artist-artwork/artist/artworks?${params.toString()}`, requestOptions);
}

/** Every artwork id this artist owns, in any state. */
export async function listArtistArtworkIds(artistId: string): Promise<string[]> {
  const { ids } = await requestService<{ ids: string[] }>("artist-artwork", `/v1/artist-artwork/artist/artwork-ids?artistId=${encodeURIComponent(artistId)}`);
  return ids;
}

export async function createArtwork(input: Record<string, unknown>, actor: Actor) {
  return requestService<Artwork>("artist-artwork", "/v1/artist-artwork/artworks", { actor, method: "POST", body: input });
}

export async function updateArtwork(id: string, input: Record<string, unknown>, actor: Actor) {
  return requestService<Artwork>("artist-artwork", `/v1/artist-artwork/artworks/${encodeURIComponent(id)}`, { actor, method: "PATCH", body: input });
}

export async function resubmitArtist(id: string, message: string, actor: Actor, options: { timeoutMs?: number } = {}) {
  return requestService<Artist>("artist-artwork", `/v1/artist-artwork/artists/${encodeURIComponent(id)}/resubmit`, { actor, method: "POST", body: { message }, ...options });
}

export async function updateArtistProfile(id: string, input: Record<string, unknown>, actor: Actor, options: { timeoutMs?: number } = {}) {
  return requestService<Artist>("artist-artwork", `/v1/artist-artwork/artists/${encodeURIComponent(id)}`, { actor, method: "PATCH", body: input, ...options });
}

/** Artist dispute (`disputed`) or admin decision (`confirmed_ai` / `cleared` / `clean`) on an AI label; 409 when the work is not in a state that allows it. */
export async function setArtworkAiStatus(id: string, input: { status: "disputed" | "confirmed_ai" | "cleared" | "clean"; reviewerId?: string }) {
  return requestService<Artwork>("artist-artwork", `/v1/artist-artwork/artworks/${encodeURIComponent(id)}/ai-status`, { method: "POST", body: input });
}
