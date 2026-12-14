import type { MusicTrack, MusicTrackCreate, PricingOverview, AdminNotification, AdminStats, Artist, Artwork, Complaint, Order, Shipment } from "@atelier/contracts";
import { requestService } from "../http-client";

export function getVerificationQueue() { return requestService<{ artists: unknown[]; artworks: unknown[] }>("admin", "/v1/admin/verification-queue"); }
/** `analytics` adds the dashboard-only blocks (trend, top sellers, outcomes); the sidebar badges ask without it. */
export function getAdminStats(analytics = false) { return requestService<AdminStats>("admin", `/v1/admin/stats${analytics ? "?include=analytics" : ""}`, { timeoutMs: 5000 }); }
export function getComplaints() { return requestService<{ items: Complaint[]; total: number }>("admin", "/v1/admin/complaints"); }
export function getComplaintsByReporter(reporterId: string) { return requestService<{ items: Complaint[] }>("admin", `/v1/admin/complaints/by-reporter?reporterId=${encodeURIComponent(reporterId)}`); }
export function getComplaintDetail(id: string) { return requestService<Record<string, unknown>>("admin", `/v1/admin/complaints/${encodeURIComponent(id)}`, { timeoutMs: 8000 }); }
export function createComplaint(input: Record<string, unknown>) { return requestService<Complaint>("admin", "/v1/admin/complaints", { method: "POST", body: input }); }
export function resolveComplaint(id: string, input: Record<string, unknown>) { return requestService<Complaint>("admin", `/v1/admin/complaints/${encodeURIComponent(id)}/resolve`, { method: "POST", body: input }); }
export function getAdminOrders(params: { status?: string; q?: string; artworkIds?: string[]; from?: string; to?: string; page: number; limit: number }) {
  const query = new URLSearchParams({ page: String(params.page), limit: String(params.limit) });
  if (params.status) query.set("status", params.status);
  if (params.q) query.set("q", params.q);
  if (params.artworkIds?.length) query.set("artworkIds", params.artworkIds.join(","));
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  return requestService<{ items: (Order & { shipment: Shipment | null })[]; total: number }>("admin", `/v1/admin/orders?${query.toString()}`);
}
const orderPath = (id: string) => `/v1/admin/orders/${encodeURIComponent(id)}`;
export function deleteAdminOrder(id: string) { return requestService<{ ok: boolean }>("admin", orderPath(id), { method: "DELETE", timeoutMs: 8000 }); }
export function cancelAdminOrder(id: string) { return requestService<{ ok: boolean }>("admin", `${orderPath(id)}/cancel`, { method: "POST", timeoutMs: 8000 }); }
export function updateAdminOrderAddress(id: string, input: { shippingAddress: Record<string, unknown> }) { return requestService<{ ok: boolean }>("admin", `${orderPath(id)}/shipping-address`, { method: "PATCH", body: input, timeoutMs: 8000 }); }
export function getAdminArtworks(params: { status?: string; q?: string; ai?: string; page: number; limit: number }) {
  const query = new URLSearchParams({ page: String(params.page), limit: String(params.limit) });
  if (params.status) query.set("status", params.status);
  if (params.q) query.set("q", params.q);
  if (params.ai) query.set("ai", params.ai);
  return requestService<{ items: Artwork[]; total: number }>("admin", `/v1/admin/artworks?${query.toString()}`);
}
export function deleteAdminArtwork(id: string) { return requestService<{ deleted: boolean }>("admin", `/v1/admin/artworks/${encodeURIComponent(id)}`, { method: "DELETE", timeoutMs: 8000 }); }
export function getAdminArtwork(id: string) { return requestService<Artwork>("admin", `/v1/admin/artworks/${encodeURIComponent(id)}`, { timeoutMs: 5000 }); }
export function getAdminArtists(params: { status?: string }) {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  return requestService<{ items: Artist[]; total: number }>("admin", `/v1/admin/artists?${query.toString()}`);
}
export function getAdminNotifications() { return requestService<{ items: AdminNotification[] }>("admin", "/v1/admin/notifications", { timeoutMs: 5000 }); }
export function markNotificationRead(id: string) { return requestService<{ ok: boolean }>("admin", `/v1/admin/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }); }
export function markAllNotificationsRead() { return requestService<{ ok: boolean }>("admin", "/v1/admin/notifications/read-all", { method: "POST" }); }

export type SiteBanner = { text: string; enabled: boolean };
export function getSiteBanner() { return requestService<SiteBanner>("admin", "/v1/admin/site-banner", { timeoutMs: 2000 }); }
export function saveSiteBanner(input: SiteBanner) { return requestService<SiteBanner>("admin", "/v1/admin/site-banner", { method: "PUT", body: input }); }

export function listMusicTracks() { return requestService<{ items: MusicTrack[]; total: number }>("admin", "/v1/admin/music/tracks", { timeoutMs: 3000 }); }
export function createMusicTrack(input: MusicTrackCreate) { return requestService<MusicTrack>("admin", "/v1/admin/music/tracks", { method: "POST", body: input }); }
export function deleteMusicTrack(id: string) { return requestService<{ removed: boolean }>("admin", `/v1/admin/music/tracks/${encodeURIComponent(id)}`, { method: "DELETE" }); }
export function getHomeMusic() { return requestService<{ trackId: string | null }>("admin", "/v1/admin/site-music", { timeoutMs: 2000 }); }
export function saveHomeMusic(trackId: string | null) { return requestService<{ trackId: string | null }>("admin", "/v1/admin/site-music", { method: "PUT", body: { trackId } }); }
/** The sale itself lives with the owner of prices, artist-artwork. */
export function getPricingOverview() { return requestService<PricingOverview>("artist-artwork", "/v1/artist-artwork/pricing", { timeoutMs: 5000 }); }
export function savePricing(input: Record<string, unknown>, actor: string) { return requestService<PricingOverview>("artist-artwork", "/v1/artist-artwork/pricing", { method: "PUT", body: { ...input, actor } }); }

export function getAdminUsers(params: { role: string; status?: string; q?: string; from?: string; to?: string; page: number; limit: number }) {
  const query = new URLSearchParams({ role: params.role, page: String(params.page), limit: String(params.limit) });
  for (const key of ["status", "q", "from", "to"] as const) if (params[key]) query.set(key, params[key]!);
  return requestService<{ items: unknown[]; total: number }>("admin", `/v1/admin/users?${query.toString()}`, { timeoutMs: 8000 });
}
export function getAdminUser(id: string) { return requestService<Record<string, unknown>>("admin", `/v1/admin/users/${encodeURIComponent(id)}`, { timeoutMs: 8000 }); }
export function suspendAdminUser(id: string, input: { actorAuthUserId: string; reason: string }) { return requestService<unknown>("admin", `/v1/admin/users/${encodeURIComponent(id)}/suspend`, { method: "POST", body: input, timeoutMs: 15000 }); }
export function reactivateAdminUser(id: string, input: { actorAuthUserId: string }) { return requestService<unknown>("admin", `/v1/admin/users/${encodeURIComponent(id)}/reactivate`, { method: "POST", body: input, timeoutMs: 15000 }); }
