import type { AccountUserLookup, AdminUserListQuery } from "@atelier/contracts";
import { InternalServiceError, requestInternalService } from "@atelier/config/service-client";

/** One row of the admin Users list. `id` is the internal account id; the detail page and the actions address a user by it. */
export type UserRow = {
  id: string;
  authUserId: string;
  fullName: string;
  email: string;
  role: "buyer" | "artist";
  createdAt: string;
  suspendedAt?: string;
  /** Latest report the artist filed during the current suspension. */
  reportedAt?: string;
  /** `suspended` wins over everything; else `active` (customers) or the artist's verification status. */
  status: string;
  orderCount?: number;
  totalSpent?: number;
  artistId?: string;
  verificationStatus?: string;
  artworkCount?: number;
  imageUrl?: string;
};

type ArtistLite = { id: string; userId?: string; displayName: string; verificationStatus: string; imageUrl?: string };

// ids go in the query string, so they travel in batches (a header line is limited to 16 KB)
const BATCH = 100;
const chunks = <T>(items: T[]): T[][] => Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) => items.slice(i * BATCH, (i + 1) * BATCH));

/** Postgres writes `2026-09-16 07:44:15.9+00`; make it something every JS engine parses. */
const ts = (value: string) => new Date(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).getTime();

const newestFirst = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) => ts(b.createdAt) - ts(a.createdAt) || (a.id < b.id ? 1 : -1);

/**
 * The Artists tab: artist profiles (verification status) joined with their account (email, registration, suspension)
 * and artwork counts, then filtered, searched, ordered and paged here.
 * ponytail: in memory, fine for hundreds of artists; move the join into SQL if the artist count grows into the thousands.
 */
export function mergeArtistRows(artists: ArtistLite[], accounts: AccountUserLookup[], counts: Record<string, number>, query: AdminUserListQuery): { items: UserRow[]; total: number } {
  const byUser = new Map(accounts.map((a) => [a.id, a]));
  const needle = query.q?.toLowerCase();
  const rows: UserRow[] = [];
  for (const artist of artists) {
    const account = artist.userId ? byUser.get(artist.userId) : undefined;
    if (!account) continue; // no linked account: nothing to open or act on
    const status = account.suspendedAt ? "suspended" : artist.verificationStatus;
    if (query.status === "active" ? account.suspendedAt : query.status && query.status !== status) continue;
    if (needle && !`${account.fullName} ${artist.displayName} ${account.email}`.toLowerCase().includes(needle)) continue;
    if (query.from && ts(account.createdAt) < ts(query.from)) continue;
    if (query.to && ts(account.createdAt) >= ts(query.to)) continue;
    rows.push({
      id: account.id,
      authUserId: account.authUserId,
      fullName: account.fullName || artist.displayName,
      email: account.email,
      role: "artist",
      createdAt: account.createdAt,
      ...(account.suspendedAt ? { suspendedAt: account.suspendedAt } : {}),
      ...(account.reportedAt ? { reportedAt: account.reportedAt } : {}),
      status,
      artistId: artist.id,
      verificationStatus: artist.verificationStatus,
      artworkCount: counts[artist.id] ?? 0,
      ...(artist.imageUrl ? { imageUrl: artist.imageUrl } : {}),
    });
  }
  rows.sort(newestFirst);
  return { total: rows.length, items: rows.slice((query.page - 1) * query.limit, query.page * query.limit) };
}

async function accountsByIds(ids: string[]): Promise<AccountUserLookup[]> {
  const parts = await Promise.all(chunks(ids).map((part) => requestInternalService<{ items: AccountUserLookup[] }>("account", `/v1/account/users/by-ids?ids=${part.join(",")}`)));
  return parts.flatMap((p) => p.items);
}

async function buyerStats(authIds: string[]): Promise<Map<string, { orderCount: number; totalSpent: number }>> {
  const parts = await Promise.all(chunks(authIds).map((part) => requestInternalService<{ items: { buyerId: string; orderCount: number; totalSpent: number }[] }>("commerce", `/v1/commerce/orders/buyer-stats?ids=${part.join(",")}`)));
  return new Map(parts.flatMap((p) => p.items).map((s) => [s.buyerId, s]));
}

export async function buildUserList(query: AdminUserListQuery): Promise<{ items: UserRow[]; total: number }> {
  if (query.role === "buyer") {
    // pending / verified / rejected only exist for artists
    if (query.status && query.status !== "active" && query.status !== "suspended") return { items: [], total: 0 };
    const params = new URLSearchParams({ role: "buyer", page: String(query.page), limit: String(query.limit) });
    for (const key of ["status", "q", "from", "to"] as const) if (query[key]) params.set(key, query[key]!);
    const page = await requestInternalService<{ items: AccountUserLookup[]; total: number }>("account", `/v1/account/users?${params.toString()}`);
    const stats = await buyerStats(page.items.map((u) => u.authUserId)).catch(() => new Map());
    return {
      total: page.total,
      items: page.items.map((u) => ({
        id: u.id,
        authUserId: u.authUserId,
        fullName: u.fullName,
        email: u.email,
        role: "buyer" as const,
        createdAt: u.createdAt,
        ...(u.suspendedAt ? { suspendedAt: u.suspendedAt } : {}),
        status: u.suspendedAt ? "suspended" : "active",
        orderCount: stats.get(u.authUserId)?.orderCount ?? 0,
        totalSpent: stats.get(u.authUserId)?.totalSpent ?? 0,
      })),
    };
  }

  const { items: artists } = await requestInternalService<{ items: ArtistLite[] }>("artist-artwork", "/v1/artist-artwork/artists?status=all");
  const accounts = await accountsByIds([...new Set(artists.map((a) => a.userId).filter((id): id is string => Boolean(id)))]);
  const shown = mergeArtistRows(artists, accounts, {}, { ...query, page: 1, limit: 100000 }).items; // filters and order decided first, counts only for the page
  const page = shown.slice((query.page - 1) * query.limit, query.page * query.limit);
  const counts: Record<string, number> = {};
  const countParts = await Promise.all(chunks(page.map((r) => r.artistId!)).map((part) => requestInternalService<{ items: { artistId: string; artworkCount: number }[] }>("artist-artwork", `/v1/artist-artwork/artists/artwork-counts?ids=${part.join(",")}`).catch(() => ({ items: [] }))));
  for (const item of countParts.flatMap((p) => p.items)) counts[item.artistId] = item.artworkCount;
  return { total: shown.length, items: page.map((r) => ({ ...r, artworkCount: counts[r.artistId!] ?? 0 })) };
}

/** A section that failed to load degrades to `unavailable` instead of failing the whole page (same idea as getStats). */
async function section<T>(name: string, unavailable: string[], load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch {
    unavailable.push(name);
    return null;
  }
}

export async function buildUserDetail(id: string, loadComplaints: (reporterAuthId: string) => Promise<unknown[]>) {
  const found = await requestInternalService<{ user: AccountUserLookup; actions: unknown[]; reports: unknown[] }>("account", `/v1/account/users/${encodeURIComponent(id)}`);
  const { user } = found;
  const unavailable: string[] = [];
  const complaints = await section("complaints", unavailable, () => loadComplaints(user.authUserId));

  if (user.role === "artist") {
    const artist = await section("artist", unavailable, () => requestInternalService<{ id: string; displayName: string; verificationStatus: string; location?: string; nationality?: string; bio?: string; imageUrl?: string; verificationNote?: string; suspended?: boolean }>("artist-artwork", `/v1/artist-artwork/artists/by-user/${encodeURIComponent(user.id)}`));
    // Self-heal: the mirror on the artist profile should always follow the account (a failed sync is repaired when the admin looks).
    if (artist && Boolean(artist.suspended) !== Boolean(user.suspendedAt) && (await syncArtistSuspension(user.id, Boolean(user.suspendedAt))) === "ok") artist.suspended = Boolean(user.suspendedAt) || undefined;
    const artistId = artist?.id;
    const [artworks, orders, earnings] = artistId
      ? await Promise.all([
          section("artworks", unavailable, () => requestInternalService<{ items: unknown[]; total: number }>("artist-artwork", `/v1/artist-artwork/artist/artworks?artistId=${encodeURIComponent(artistId)}&limit=50`)),
          section("orders", unavailable, () => requestInternalService<{ items: unknown[]; total: number }>("commerce", `/v1/commerce/artist-orders?artistId=${encodeURIComponent(artistId)}`)),
          section("earnings", unavailable, () => requestInternalService<unknown>("commerce", `/v1/commerce/artist-earnings?artistId=${encodeURIComponent(artistId)}`)),
        ])
      : [null, null, null];
    return { ...found, artist, artworks, orders, earnings, complaints, unavailable };
  }

  const [orders, stats] = await Promise.all([
    section("orders", unavailable, () => requestInternalService<{ items: unknown[]; total: number }>("commerce", `/v1/commerce/orders/admin?buyerId=${encodeURIComponent(user.authUserId)}&limit=50`)),
    section("stats", unavailable, async () => (await buyerStats([user.authUserId])).get(user.authUserId) ?? { orderCount: 0, totalSpent: 0 }),
  ]);
  return { ...found, orders, stats, complaints, unavailable };
}

/**
 * Mirrors an account's suspension onto its artist profile (the artist service hides a suspended artist's work from the
 * public listings). The lock itself already happened, so a failure never throws: it retries once and reports "failed".
 */
export async function syncArtistSuspension(userId: string, suspended: boolean, request: typeof requestInternalService = requestInternalService): Promise<"ok" | "no-profile" | "failed"> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await request("artist-artwork", `/v1/artist-artwork/artists/by-user/${encodeURIComponent(userId)}/suspension`, { method: "PATCH", body: { suspended } });
      return "ok";
    } catch (error) {
      if (error instanceof InternalServiceError && error.status === 404) return "no-profile"; // a customer has no artist profile
    }
  }
  return "failed";
}

/** Suspend (`reason` set) or reactivate (`reason` null) through the account service, which owns the flag and the history. */
export async function changeSuspension(id: string, actorAuthUserId: string, reason: string | null) {
  const result = await requestInternalService<{ user: AccountUserLookup }>("account", `/v1/account/users/${encodeURIComponent(id)}/${reason === null ? "reactivate" : "suspend"}`, {
    method: "POST",
    body: reason === null ? { actorAuthUserId } : { actorAuthUserId, reason },
  });
  // Derived from the resulting account state, so repeating a lock/unlock also repairs a mirror that failed earlier.
  const mirrored = await syncArtistSuspension(id, Boolean(result.user.suspendedAt));
  return mirrored === "failed" ? { ...result, warning: "The account was updated, but the artist's artworks could not be hidden or restored just now. Lock and unlock again to retry." } : result;
}
