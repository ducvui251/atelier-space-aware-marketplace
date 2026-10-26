import type { AdminNotification, Complaint } from "@atelier/contracts";
import { query, type PoolClient } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";

type ComplaintRow = { id: string; order_id: string | null; artwork_id: string | null; reporter_id: string; reason: string; status: Complaint["status"]; resolution_note: string | null };

function mapComplaint(row: ComplaintRow): Complaint {
  return {
    id: row.id,
    reporterId: row.reporter_id,
    reason: row.reason,
    status: row.status,
    ...(row.order_id ? { orderId: row.order_id } : {}),
    ...(row.artwork_id ? { artworkId: row.artwork_id } : {}),
    ...(row.resolution_note ? { resolutionNote: row.resolution_note } : {}),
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
    `select id::text, order_id::text, artwork_id::text, reporter_id::text, reason, status, resolution_note
     from admin.complaints order by (status = 'open') desc, created_at desc`,
  );
  return rows.map(mapComplaint);
}

/** One complaint with the fields the list does not carry (when it was filed, the evidence link). */
export async function findComplaint(id: string): Promise<(Complaint & { createdAt: string; evidenceUrl?: string }) | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const rows = await query<ComplaintRow & { created_at: string; evidence_url: string | null }>(
    `select id::text, order_id::text, artwork_id::text, reporter_id::text, reason, status, resolution_note, created_at::text, evidence_url
     from admin.complaints where id = $1::uuid`,
    [id],
  );
  const row = rows[0];
  return row ? { ...mapComplaint(row), createdAt: row.created_at, ...(row.evidence_url ? { evidenceUrl: row.evidence_url } : {}) } : null;
}

export async function listComplaintsByReporter(reporterAuthId: string): Promise<Complaint[]> {
  const rows = await query<ComplaintRow>(
    `select id::text, order_id::text, artwork_id::text, reporter_id::text, reason, status, resolution_note
     from admin.complaints where reporter_id = $1::uuid order by created_at desc`,
    [reporterAuthId],
  );
  return rows.map(mapComplaint);
}

export async function createComplaint(input: { authUserId: string; orderId?: string; artworkId?: string; reason: string; evidenceUrl?: string }): Promise<Complaint> {
  const rows = await query<ComplaintRow>(
    `insert into admin.complaints (order_id, artwork_id, reporter_id, reason, evidence_url)
     values ($2::uuid, $3::uuid, $1::uuid, $4, $5)
     returning id::text, order_id::text, artwork_id::text, reporter_id::text, reason, status, resolution_note`,
    [input.authUserId, input.orderId ?? null, input.artworkId ?? null, input.reason, input.evidenceUrl ?? null],
  );
  // No event round-trip needed here — Admin already owns this row (same
  // request, same schema), unlike ArtworkPublished/ArtworkResubmitted which
  // cross a service boundary and go through the event consumer instead.
  const reasonPreview = input.reason.length > 80 ? `${input.reason.slice(0, 80)}…` : input.reason;
  await insertNotification({
    type: "ComplaintOpened",
    title: input.artworkId && !input.orderId ? "Item reported" : "New complaint",
    body: reasonPreview,
    link: "/admin/complaints",
  });
  return mapComplaint(rows[0]);
}

export async function resolveComplaint(id: string, status: "resolved" | "rejected", note: string | undefined): Promise<Complaint | null> {
  const rows = await query<ComplaintRow>(
    `update admin.complaints set status = $2, resolution_note = $3, updated_at = now() where id::text = $1
     returning id::text, order_id::text, reporter_id::text, reason, status, resolution_note`, [id, status, note ?? null],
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
  await query(`update admin.order_feed set status = 'shipped', updated_at = now() where order_id = $1::uuid`, [input.orderId], client);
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
/** Paid revenue per UTC day for the last `periodDays` days, every day present, from the same source as the revenue card. */
async function getRevenueTrend(periodDays: number): Promise<{ period: "day"; from: string; to: string; timezone: "UTC"; currency: string; series: { period: string; amount: number }[] }> {
  const day = (offset: number) => new Date(Date.now() - offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const from = day(periodDays - 1);
  const to = day(0);
  const { series } = await requestInternalService<{ series: { period: string; amount: number }[] }>("commerce", `/v1/commerce/revenue-trend?from=${from}&to=${to}&period=day`);
  return { period: "day", from, to, timezone: "UTC", currency: "USD", series };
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
export async function getAdminArtworks(query_: { status?: string; q?: string; page: number; limit: number }) {
  const params = new URLSearchParams({ page: String(query_.page), limit: String(query_.limit) });
  if (query_.status) params.set("status", query_.status);
  if (query_.q) params.set("q", query_.q);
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

export async function getStats() {
  const results = await Promise.allSettled([
    requestInternalService<{ artists: Record<string, number>; artworks: Record<string, number> }>("artist-artwork", "/v1/artist-artwork/verification-counts"),
    query<{ count: string }>(`select count(*)::text as count from admin.complaints where status = 'open'`),
    requestInternalService<{ totalOrders: number; revenue: number; paidOrders: number; awaitingPayment: number; statusCounts: Record<string, number> }>("commerce", "/v1/commerce/stats"),
    getRevenueTrend(30),
    getComplaintStatusCounts(),
  ]);
  const [verificationResult, complaintsResult, commerceResult, revenueTrendResult, complaintStatusResult] = results;
  const emptyStatusCounts = { pending: 0, verified: 0, rejected: 0 };
  const verificationStatusCounts = verificationResult.status === "fulfilled" ? verificationResult.value : { artists: emptyStatusCounts, artworks: emptyStatusCounts };
  const complaints = complaintsResult.status === "fulfilled" ? complaintsResult.value : [];
  const commerceStats = commerceResult.status === "fulfilled" ? commerceResult.value : { totalOrders: 0, revenue: 0, paidOrders: 0, awaitingPayment: 0, statusCounts: {} as Record<string, number> };
  const revenueTrend = revenueTrendResult.status === "fulfilled" ? revenueTrendResult.value : null;
  // Same statuses the linked /admin/orders lists filter by, counted from the orders themselves (cancelled orders are not "work to do").
  const orderStatusCounts = Object.fromEntries(["pending", "paid", "shipped", "completed"].map((status) => [status, commerceStats.statusCounts[status] ?? 0]));
  const complaintStatusCounts = complaintStatusResult.status === "fulfilled" ? complaintStatusResult.value : { open: 0, resolved: 0, rejected: 0 };
  return {
    pendingArtists: verificationStatusCounts.artists.pending ?? 0,
    pendingArtworks: verificationStatusCounts.artworks.pending ?? 0,
    openComplaints: Number(complaints[0]?.count ?? 0),
    totalOrders: commerceStats.totalOrders,
    revenue: commerceStats.revenue,
    paidOrders: commerceStats.paidOrders,
    awaitingPayment: commerceStats.awaitingPayment,
    revenueTrend,
    orderStatusCounts,
    verificationStatusCounts,
    complaintStatusCounts,
  };
}
