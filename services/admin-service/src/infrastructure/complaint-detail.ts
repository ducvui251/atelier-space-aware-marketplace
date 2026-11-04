import type { AccountUserLookup } from "@atelier/contracts";
import { requestInternalService } from "@atelier/config/service-client";

export type ComplaintRecord = { id: string; orderId?: string; artworkId?: string; reporterId: string; reason: string; status: string; resolutionNote?: string; evidenceUrl?: string; createdAt?: string; kind?: string; aiScore?: number; aiModel?: string };

type OrderLite = { id: string; buyerId: string; artworkId: string; status: string; totalAmount: number; currency: string; createdAt: string; shippingAddress?: unknown };
type ArtworkLite = { id: string; title: string; imageUrl?: string; artist?: string; artistId?: string; creationMethod?: string; aiTool?: string; aiPrompt?: string; aiMetadataHit?: boolean; aiScore?: number; aiModel?: string; aiDetectionStatus?: string };
type ArtistLite = { id: string; displayName: string; userId?: string };

const party = (account: AccountUserLookup | undefined) => (account ? { id: account.id, authUserId: account.authUserId, fullName: account.fullName, email: account.email, role: account.role } : null);

/**
 * Everything the admin needs to judge a complaint in one popup: who reported it, the order (and its buyer), the artwork
 * and the artist who sold it, each with the ids needed to open them. A part that cannot be loaded is named in
 * `unavailable` instead of failing the whole answer.
 */
export async function buildComplaintDetail(complaint: ComplaintRecord, request: typeof requestInternalService = requestInternalService) {
  const unavailable: string[] = [];
  async function section<T>(name: string, load: () => Promise<T>): Promise<T | null> {
    try {
      return await load();
    } catch {
      unavailable.push(name);
      return null;
    }
  }

  const order = complaint.orderId ? await section("order", () => request<OrderLite>("commerce", `/v1/commerce/orders/${encodeURIComponent(complaint.orderId!)}`)) : null;
  const artworkId = complaint.artworkId ?? order?.artworkId;
  const artwork = artworkId ? await section("artwork", () => request<ArtworkLite>("artist-artwork", `/v1/artist-artwork/artworks/${encodeURIComponent(artworkId)}`)) : null;
  const artist = artwork?.artistId ? await section("artist", () => request<ArtistLite>("artist-artwork", `/v1/artist-artwork/artists/${encodeURIComponent(artwork.artistId!)}`)) : null;

  const authIds = [...new Set([complaint.reporterId, order?.buyerId].filter((id): id is string => Boolean(id)))];
  const [people, sellers] = await Promise.all([
    section("people", () => request<{ items: AccountUserLookup[] }>("account", `/v1/account/users/by-auth-ids?ids=${authIds.join(",")}`)),
    artist?.userId ? section("seller", () => request<{ items: AccountUserLookup[] }>("account", `/v1/account/users/by-ids?ids=${artist.userId}`)) : Promise.resolve(null),
  ]);
  const byAuth = new Map((people?.items ?? []).map((account) => [account.authUserId, account]));

  return {
    complaint,
    reporter: party(byAuth.get(complaint.reporterId)),
    buyer: order ? party(byAuth.get(order.buyerId)) : null,
    order,
    artwork,
    artist: artist ? { id: artist.id, displayName: artist.displayName, account: party(sellers?.items[0]) } : null,
    unavailable,
  };
}
