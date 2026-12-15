import type { AdminNotification, AdminStats, Artwork, Complaint, TrendPoint } from "@atelier/contracts";
import { query, type PoolClient } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";
import { rankTopSellers, splitTrend } from "../domain/dashboard-stats.ts";

type ComplaintRow = { id: string; order_id: string | null; artwork_id: string | null; reporter_id: string; reason: string; status: Complaint["status"]; resolution_note: string | null; kind: Complaint["kind"] | null; ai_score: string | null; ai_model: string | null };

/** Columns every complaint read returns, so a dispute's detector score and kind travel with it. */
const COMPLAINT_COLUMNS = `id::text, order_id::text, artwork_id::text, reporter_id::text, reason, status, resolution_note, kind, ai_score::text, ai_model`;

function mapComplaint(row: ComplaintRow): Complaint {
  return {
    id: row.id,
    reporterId: row.reporter_id,
    reason: row.reason,
    status: row.status,
    ...(row.order_id ? { orderId: row.order_id } : {}),
    ...(row.artwork_id ? { artworkId: row.artwork_id } : {}),
    ...(row.resolution_note ? { resolutionNote: row.resolution_note } : {}),
    // "report" is the default, so only a dispute carries the extra fields.
    ...(row.kind && row.kind !== "report" ? { kind: row.kind } : {}),
    ...(row.ai_score !== null && row.ai_score !== undefined ? { aiScore: Number(row.ai_score) } : {}),
    ...(row.ai_model ? { aiModel: row.ai_model } : {}),
  };
}

type NotificationRow = { id: string; type: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

function mapNotification(row: NotificationRow): AdminNotification {
  return {
    id: row.id, type: row.type, title: row.title,
    ...(row.body ? { body: row.body } : {}),
    ...(row.link ? { link: row.link } : {}),
    ...(row.read_at ? { readAt: row.read_at } : {}),
    createdAt: row.created_at,
  };
}

/** Write side for admin.notifications — called from the event consumer (server.ts) and from createComplaint below. */
export async function insertNotification(input: { type: string; title: string; body?: string; link?: string }, client?: PoolClient): Promise<void> {
  await query(
    `insert into admin.notifications (type, title, body, link) values ($1, $2, $3, $4)`,
    [input.type, input.title, input.body ?? null, input.link ?? null],
    client,
  );
}

export async function listNotifications(limit = 30): Promise<AdminNotification[]> {
  const rows = await query<NotificationRow>(
    `select id::text, type, title, body, link, read_at::text, created_at::text
     from admin.notifications order by created_at desc limit $1`,
    [limit],
  );
  return rows.map(mapNotification);
}

export async function markNotificationRead(id: string): Promise<void> {
  await query(`update admin.notifications set read_at = now() where id::text = $1 and read_at is null`, [id]);
}

export async function markAllNotificationsRead(): Promise<void> {
  await query(`update admin.notifications set read_at = now() where read_at is null`);
}

/**
 * reporter_id stores the caller-supplied Supabase auth user id directly
 * (same convention as commerce.orders.buyer_id) — Admin does not join
 * account.users to resolve it.
 */
export async function listComplaints(): Promise<Complaint[]> {
  const rows = await query<ComplaintRow>(
    `select ${COMPLAINT_COLUMNS}
     from admin.complaints order by (status = 'open') desc, (kind = 'ai_flag_dispute' and status = 'open') desc, created_at desc`,
  );
  return rows.map(mapComplaint);
}

/** One complaint with the fields the list does not carry (when it was filed, the evidence link). */
export async function findComplaint(id: string): Promise<(Complaint & { createdAt: string; evidenceUrl?: string }) | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const rows = await query<ComplaintRow & { created_at: string; evidence_url: string | null }>(
    `select ${COMPLAINT_COLUMNS}, created_at::text, evidence_url
     from admin.complaints where id = $1::uuid`,
    [id],
  );
  const row = rows[0];
  return row ? { ...mapComplaint(row), createdAt: row.created_at, ...(row.evidence_url ? { evidenceUrl: row.evidence_url } : {}) } : null;
}

export async function listComplaintsByReporter(reporterAuthId: string): Promise<Complaint[]> {
  const rows = await query<ComplaintRow>(
    `select ${COMPLAINT_COLUMNS}
     from admin.complaints where reporter_id = $1::uuid order by created_at desc`,
    [reporterAuthId],
  );
  return rows.map(mapComplaint);
}

export async function createComplaint(input: { authUserId: string; orderId?: string; artworkId?: string; reason: string; evidenceUrl?: string; kind?: "report" | "ai_flag_dispute" | "return"; aiScore?: number; aiModel?: string }, client?: PoolClient): Promise<Complaint> {
  const kind = input.kind ?? "report";
  const rows = await query<ComplaintRow>(
    `insert into admin.complaints (order_id, artwork_id, reporter_id, reason, evidence_url, kind, ai_score, ai_model)
     values ($2::uuid, $3::uuid, $1::uuid, $4, $5, $6, $7, $8)
     returning ${COMPLAINT_COLUMNS}`,
    [input.authUserId, input.orderId ?? null, input.artworkId ?? null, input.reason, input.evidenceUrl ?? null, kind, input.aiScore ?? null, input.aiModel ?? null],
    client,
  );
  // No event round-trip needed here — Admin already owns this row (same
  // request, same schema), unlike ArtworkPublished/ArtworkResubmitted which
  // cross a service boundary and go through the event consumer instead.
  const reasonPreview = input.reason.length > 80 ? `${input.reason.slice(0, 80)}…` : input.reason;
  await insertNotification({
    type: "ComplaintOpened",
    title: kind === "ai_flag_dispute" ? "AI label disputed" : kind === "return" ? "Return requested" : input.artworkId && !input.orderId ? "Item reported" : "New complaint",
    body: reasonPreview,
    link: "/admin/complaints",
  }, client);
  return mapComplaint(rows[0]);
}

export async function resolveComplaint(id: string, status: "resolved" | "rejected", note: string | undefined): Promise<Complaint | null> {
  const rows = await query<ComplaintRow>(
    `update admin.complaints set status = $2, resolution_note = $3, updated_at = now() where id::text = $1
     returning ${COMPLAINT_COLUMNS}`, [id, status, note ?? null],
  );
  return rows[0] ? mapComplaint(rows[0]) : null;
}

/**
 * Populated from Commerce's OrderCreated.v1/PaymentSucceeded.v1 events
 * (Phase 5), not read here — this is the write side the event consumer
 * calls. Each upsert only touches the fields its own event actually
 * knows about; `status` is set unconditionally by whichever event this
 * is, but never regressed by the *other* event arriving out of order
 * (OrderCreated's upsert never overwrites an existing row's status).
 */
export async function upsertOrderFeedCreated(input: { orderId: string; buyerId: string; artworkId: string; amount: number; currency: string }, client?: PoolClient): Promise<void> {
  await query(
    `insert into admin.order_feed (order_id, buyer_id, artwork_id, amount, currency, status)
     values ($1::uuid, $2::uuid, $3::uuid, $4, $5, 'pending')
     on conflict (order_id) do update set buyer_id = excluded.buyer_id, artwork_id = excluded.artwork_id, amount = excluded.amount, currency = excluded.currency, updated_at = now()`,
    [input.orderId, input.buyerId, input.artworkId, input.amount, input.currency],
    client,
  );
}

export async function markOrderFeedPaid(input: { orderId: string; buyerId: string; artworkId: string; amount: number; currency: string }, client?: PoolClient): Promise<void> {
  await query(
    `insert into admin.order_feed (order_id, buyer_id, artwork_id, amount, currency, status)
     values ($1::uuid, $2::uuid, $3::uuid, $4, $5, 'paid')
     on conflict (order_id) do update set status = 'paid', amount = excluded.amount, currency = excluded.currency, updated_at = now()`,
    [input.orderId, input.buyerId, input.artworkId, input.amount, input.currency],
    client,
  );
}

/**
 * OrderShipped can only occur for an order that already exists (Commerce's
 * shipOrder requires an existing order row), so unlike the two functions
 * above this is a plain UPDATE, not a self-sufficient upsert — there's no
 * real out-of-order-delivery case to defend against here.
 */
export async function markOrderFeedShipped(input: { orderId: string }, client?: PoolClient): Promise<void> {
  await query(`update admin.order_feed set status = 'shipped', updated_at = now() where order_id = $1::uuid and status <> 'completed'`, [input.orderId], client);
}

/** Driven by Commerce's OrderCompleted (the buyer confirmed, or the 48 h sweep): the feed no longer reads "shipped" for a completed order. */
export async function markOrderFeedCompleted(input: { orderId: string }, client?: PoolClient): Promise<void> {
  await query(`update admin.order_feed set status = 'completed', updated_at = now() where order_id = $1::uuid`, [input.orderId], client);
}

/**
 * Phase 6, G-04 — driven by Commerce's PaymentFailed.v1 (itself only
 * emitted from a real Stripe `payment_intent.payment_failed` webhook). Same
 * self-sufficient-upsert shape as `upsertOrderFeedCreated`/`markOrderFeedPaid`:
 * a failure can arrive before this service has ever seen the corresponding
 * OrderCreated event, so this must be able to create the row on its own.
 */
export async function markOrderFeedFailed(input: { orderId: string; buyerId: string; artworkId: string; amount: number; currency: string }, client?: PoolClient): Promise<void> {
  await query(
    `insert into admin.order_feed (order_id, buyer_id, artwork_id, amount, currency, status)
     values ($1::uuid, $2::uuid, $3::uuid, $4, $5, 'failed')
     on conflict (order_id) do update set status = 'failed', amount = excluded.amount, currency = excluded.currency, updated_at = now()`,
    [input.orderId, input.buyerId, input.artworkId, input.amount, input.currency],
    client,
  );
}


/**
 * Admin overview chart data. The order status counts below still come from the
 * event-driven `admin.order_feed` (pending/paid/shipped; the "failed" bucket is
 * excluded). Revenue no longer does: the card and the trend both come from
 * Commerce, so they share one definition and always agree.
 */
const dayOffset = (offset: number) => new Date(Date.now() - offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Paid revenue per UTC day for the last `periodDays` days and the `periodDays` before them, every day present, from the same source as the revenue card. */
async function getRevenueTrend(periodDays: number): Promise<NonNullable<AdminStats["revenueTrend"]>> {
  const from = dayOffset(periodDays - 1);
  const to = dayOffset(0);
  const { series } = await requestInternalService<{ series: TrendPoint[] }>("commerce", `/v1/commerce/revenue-trend?from=${dayOffset(periodDays * 2 - 1)}&to=${to}&period=day`);
  const { previous, current } = splitTrend(series, periodDays);
  return { period: "day", from, to, timezone: "UTC", currency: "USD", series: current, previousSeries: previous };
}

const TOP_SELLERS_STEP_TIMEOUT_MS = 2000;

/** The best-selling artworks and artists (paid revenue) over the last `periodDays` days. */
async function getTopSellers(periodDays: number): Promise<NonNullable<AdminStats["topSellers"]>> {
  const from = dayOffset(periodDays - 1);
  const to = dayOffset(0);
  // Two calls in a row must finish inside the gateway's 5 s for this endpoint, so each gets 2 s: a slow chain becomes `topSellers: null`, not a failed dashboard.
  const { items } = await requestInternalService<{ items: { artworkId: string; revenue: number; orders: number }[] }>("commerce", `/v1/commerce/top-sellers?from=${from}&to=${to}`, { timeoutMs: TOP_SELLERS_STEP_TIMEOUT_MS });
  const found = items.length
    ? await requestInternalService<{ items: Pick<Artwork, "id" | "title" | "artistId" | "artist">[] }>("artist-artwork", `/v1/artist-artwork/artworks?ids=${items.map((item) => item.artworkId).join(",")}&status=all`, { timeoutMs: TOP_SELLERS_STEP_TIMEOUT_MS })
    : { items: [] };
  const info = new Map(found.items.map((artwork) => [artwork.id, { title: artwork.title, artistId: artwork.artistId, artist: artwork.artist }]));
  return { currency: "USD", from, to, ...rankTopSellers(items, info) };
}

/** Open complaints and when the oldest one was filed (ISO text, so a browser can read it). */
async function getComplaintQueue(): Promise<{ pending: number; oldestAt: string | null }> {
  const rows = await query<{ count: string; oldest: string | null }>(
    `select count(*)::text as count, to_char(min(created_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as oldest from admin.complaints where status = 'open'`,
  );
  return { pending: Number(rows[0]?.count ?? 0), oldestAt: rows[0]?.oldest ?? null };
}

/**
 * Deliberately excludes order_feed's "failed" bucket (payment-failed
 * events): every one of those orders already surfaces here as
 * "cancelled" in commerce.orders itself, so showing "Failed" on the
 * dashboard just double-counted the same orders under a second, made-up
 * label that had no real status to filter /admin/orders by — a dead-end
 * stat, not a mock one.
 */
async function getComplaintStatusCounts(): Promise<Record<string, number>> {
  const rows = await query<{ status: string; count: string }>(
    `select status, count(*)::text as count from admin.complaints group by status`,
  );
  const counts: Record<string, number> = { open: 0, resolved: 0, rejected: 0 };
  for (const row of rows) counts[row.status] = Number(row.count);
  return counts;
}

/**
 * Full order detail (shipping address, shipment/tracking, status) for the
 * Orders management page — admin.order_feed (above) only carries enough for
 * the overview's aggregate counts/trend, not per-order detail, so this
 * proxies straight through to Commerce's own orders table instead of
 * duplicating it here.
 */
export async function getAdminOrders(query_: { status?: string; q?: string; artworkIds?: string[]; from?: string; to?: string; page: number; limit: number }) {
  const params = new URLSearchParams({ page: String(query_.page), limit: String(query_.limit) });
  if (query_.status) params.set("status", query_.status);
  if (query_.q) params.set("q", query_.q);
  if (query_.artworkIds?.length) params.set("artworkIds", query_.artworkIds.join(","));
  if (query_.from) params.set("from", query_.from);
  if (query_.to) params.set("to", query_.to);
  return requestInternalService<{ items: unknown[]; total: number }>("commerce", `/v1/commerce/orders/admin?${params.toString()}`);
}

/** An order that was deleted also leaves the admin's own copy of the order feed. */
export async function dropOrderFeedRow(orderId: string): Promise<void> {
  await query(`delete from admin.order_feed where order_id::text = $1`, [orderId]);
}

/** Artwork verification browser, paginated — proxies to Artist & Artwork, same shape as getAdminOrders above. */
export async function getAdminArtworks(query_: { status?: string; q?: string; ai?: string; page: number; limit: number }) {
  const params = new URLSearchParams({ page: String(query_.page), limit: String(query_.limit) });
  if (query_.status) params.set("status", query_.status);
  if (query_.q) params.set("q", query_.q);
  if (query_.ai) params.set("ai", query_.ai);
  return requestInternalService<{ items: unknown[]; total: number }>("artist-artwork", `/v1/artist-artwork/artworks/admin?${params.toString()}`);
}

/**
 * Single-artwork admin detail view — unlike the Gateway's public
 * /api/artworks/{id} (verified-only, so a pending row 404s there on
 * purpose), this proxies straight to Artist & Artwork's plain
 * findPersistedArtwork with no status filter, so admin can open a
 * pending/rejected artwork's full detail (including pendingChanges) from
 * the review queue or a notification link.
 */
export async function getAdminArtwork(id: string) {
  return requestInternalService<unknown>("artist-artwork", `/v1/artist-artwork/artworks/${encodeURIComponent(id)}`);
}

/**
 * Artist verification browser — unlike artworks, the artist roster is small
 * enough (dozens, not thousands) that Artist & Artwork's own unpaginated
 * "everyone" endpoint is fine; filter to the requested status here rather
 * than adding pagination the caller doesn't need.
 */
export async function getAdminArtists(query_: { status?: string }) {
  const result = await requestInternalService<{ items: Array<{ verificationStatus: string }> }>("artist-artwork", "/v1/artist-artwork/artists?status=all");
  const items = query_.status ? result.items.filter((item) => item.verificationStatus === query_.status) : result.items;
  return { items, total: items.length };
}

/** `analytics` is what only the dashboard page needs (trend, top sellers, outcomes); the sidebar's badge refresh asks without it. */
export async function getStats(options: { analytics?: boolean } = {}): Promise<AdminStats> {
  const analytics = options.analytics === true;
  const results = await Promise.allSettled([
    requestInternalService<{ artists: Record<string, number>; artworks: Record<string, number>; oldestPendingAt?: { artworks: string | null; artists: string | null } }>("artist-artwork", "/v1/artist-artwork/verification-counts"),
    getComplaintQueue(),
    requestInternalService<{ totalOrders: number; revenue: number; paidOrders: number; awaitingPayment: number; statusCounts: Record<string, number>; orderOutcomes?: AdminStats["orderOutcomes"] }>("commerce", analytics ? "/v1/commerce/stats?outcomes=1" : "/v1/commerce/stats"),
    analytics ? getRevenueTrend(30) : Promise.resolve(null),
    getComplaintStatusCounts(),
    analytics ? getTopSellers(30) : Promise.resolve(null),
  ]);
  const [verificationResult, complaintsResult, commerceResult, revenueTrendResult, complaintStatusResult, topSellersResult] = results;
  const emptyStatusCounts = { pending: 0, verified: 0, rejected: 0 };
  const verificationStatusCounts = verificationResult.status === "fulfilled" ? verificationResult.value : { artists: emptyStatusCounts, artworks: emptyStatusCounts };
  const complaintQueue = complaintsResult.status === "fulfilled" ? complaintsResult.value : { pending: 0, oldestAt: null };
  const commerceStats = commerceResult.status === "fulfilled" ? commerceResult.value : { totalOrders: 0, revenue: 0, paidOrders: 0, awaitingPayment: 0, statusCounts: {} as Record<string, number> };
  const revenueTrend = revenueTrendResult.status === "fulfilled" ? revenueTrendResult.value : null;
  // Same statuses the linked /admin/orders lists filter by, counted from the orders themselves (cancelled orders are not "work to do").
  const orderStatusCounts = Object.fromEntries(["pending", "paid", "completed"].map((status) => [status, commerceStats.statusCounts[status] ?? 0]));
  const complaintStatusCounts = complaintStatusResult.status === "fulfilled" ? complaintStatusResult.value : { open: 0, resolved: 0, rejected: 0 };
  const oldest = verificationResult.status === "fulfilled" ? verificationResult.value.oldestPendingAt : undefined;
  return {
    pendingArtists: verificationStatusCounts.artists.pending ?? 0,
    pendingArtworks: verificationStatusCounts.artworks.pending ?? 0,
    openComplaints: complaintQueue.pending,
    totalOrders: commerceStats.totalOrders,
    revenue: commerceStats.revenue,
    paidOrders: commerceStats.paidOrders,
    awaitingPayment: commerceStats.awaitingPayment,
    revenueTrend,
    orderStatusCounts,
    verificationStatusCounts,
    complaintStatusCounts,
    orderOutcomes: ("orderOutcomes" in commerceStats ? commerceStats.orderOutcomes : null) ?? null,
    queues: verificationResult.status === "fulfilled"
      ? {
          artworks: { pending: verificationStatusCounts.artworks.pending ?? 0, oldestAt: oldest?.artworks ?? null },
          artists: { pending: verificationStatusCounts.artists.pending ?? 0, oldestAt: oldest?.artists ?? null },
          complaints: complaintQueue,
        }
      : null,
    topSellers: topSellersResult.status === "fulfilled" ? topSellersResult.value : null,
  };
}
