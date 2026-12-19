import type { ArtistEarnings, Order, Shipment } from "@atelier/contracts";
import { query, type PoolClient } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";
import { mapOrder, timelineColumns, type OrderRow } from "./order-row.ts";


/**
 * Includes the shipment (carrier/tracking/status), same left-join shape as
 * listArtistOrders — the buyer is the other side of the same shipment and
 * had no way to see their own tracking number before this.
 */
export async function listOrders(buyerId: string): Promise<(Order & { shipment: Shipment | null; paymentStatus: string | null; paymentProvider: string | null })[]> {
  const rows = await query<
    OrderRow & { shipment_id: string | null; carrier: string | null; tracking_number: string | null; tracking_url: string | null; label_url: string | null; shipment_status: Shipment["status"] | null }
  >(
    `select o.id::text, o.buyer_id::text, o.artwork_id::text, o.edition_type, o.total_amount::text, o.currency, o.status, o.created_at::text, o.shipping_address, ${timelineColumns("o")},
            s.id::text as shipment_id, s.carrier, s.tracking_number, s.tracking_url, s.label_url, s.status as shipment_status, p.status as payment_status, p.provider as payment_provider,
            r.rating as review_rating, r.comment as review_comment
     from commerce.orders o
     left join commerce.shipments s on s.order_id = o.id
     left join commerce.payments p on p.order_id = o.id
     left join commerce.reviews r on r.order_id = o.id
     where o.buyer_id = $1::uuid order by o.created_at desc`, [buyerId],
  );
  return rows.map((row) => ({
    ...mapOrder(row),
    paymentStatus: row.payment_status ?? null,
    paymentProvider: row.payment_provider ?? null,
    shipment: row.shipment_id
      ? { id: row.shipment_id, orderId: row.id, carrier: row.carrier ?? undefined, trackingNumber: row.tracking_number ?? undefined, trackingUrl: row.tracking_url ?? undefined, labelUrl: row.label_url ?? undefined, status: row.shipment_status! }
      : null,
  }));
}

/**
 * Platform-wide order listing for Admin — every order, not scoped to one
 * buyer or artist, with the same shipment detail listOrders/
 * listArtistOrders already join in. Admin's own service has no
 * commerce.orders access of its own (each service owns its schema), so it
 * proxies here (see admin-service's getAdminOrders) the same way it already
 * proxies to /v1/commerce/stats for the overview numbers.
 */
/**
 * How an artwork is tied to orders, for the admin's delete check: `blocking` counts orders that are live or were paid
 * (anything not cancelled, or with a successful/refunded payment); cancelled unpaid leftovers do not block.
 */
/**
 * The admin's order search: the start of the order id, or any part of the buyer's name on the order, or an artwork whose
 * title matched. `%` and `_` are searched literally. `used` is how many parameters the caller already holds, so the
 * placeholders continue from there; the matching `params` are returned to append.
 */
export function orderSearchCondition(q: string, artworkIds: string[], used: number): { sql: string; params: unknown[] } {
  const text = `$${used + 1}`;
  const parts = [`o.id::text ilike ${text} || '%' escape '\\'`, `o.shipping_address->>'fullName' ilike '%' || ${text} || '%' escape '\\'`];
  const params: unknown[] = [q.replace(/[\\%_]/g, (c) => `\\${c}`)];
  if (artworkIds.length > 0) {
    params.push(artworkIds);
    parts.push(`o.artwork_id = any($${used + 2}::uuid[])`);
  }
  return { sql: `(${parts.join(" or ")})`, params };
}

export async function getArtworkOrderUsage(artworkId: string): Promise<{ blocking: number; total: number }> {
  const rows = await query<{ blocking: string; total: string }>(
    `select count(*) filter (where o.status <> 'cancelled' or exists (select 1 from commerce.payments p where p.order_id = o.id and p.status in ('success', 'refunded')))::text as blocking,
            count(*)::text as total
     from commerce.orders o where o.artwork_id::text = $1`,
    [artworkId],
  );
  return { blocking: Number(rows[0]?.blocking ?? 0), total: Number(rows[0]?.total ?? 0) };
}

export async function listAllOrdersForAdmin(options: { status?: Order["status"]; buyerId?: string; q?: string; artworkIds?: string[]; from?: string; to?: string; page: number; limit: number }): Promise<{ items: (Order & { shipment: Shipment | null })[]; total: number }> {
  const offset = (options.page - 1) * options.limit;

  // One WHERE shared by the count and the rows, with placeholders numbered as the params are added.
  const params: unknown[] = [];
  const where = [
    // Repeated checkout attempts leave several unpaid orders for one buyer and artwork: only the newest is listed.
    // Paid and refunded orders always stay.
    `(p.status in ('success', 'refunded') or not exists (
        select 1 from commerce.orders n left join commerce.payments np on np.order_id = n.id
        where n.buyer_id = o.buyer_id and n.artwork_id = o.artwork_id and (n.created_at, n.id) > (o.created_at, o.id)
          and coalesce(np.status, '') not in ('success', 'refunded')))`,
    // ...and a buyer keeps at most one cancelled unpaid order in total, the newest (id breaks a tie: one checkout can create several orders at once).
    `(o.status <> 'cancelled' or p.status in ('success', 'refunded') or not exists (
        select 1 from commerce.orders n left join commerce.payments np on np.order_id = n.id
        where n.buyer_id = o.buyer_id and n.status = 'cancelled' and (n.created_at, n.id) > (o.created_at, o.id)
          and coalesce(np.status, '') not in ('success', 'refunded')))`,
  ];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (options.status) add("o.status = ?", options.status);
  if (options.buyerId) add("o.buyer_id = ?::uuid", options.buyerId);
  if (options.q) {
    const search = orderSearchCondition(options.q, options.artworkIds ?? [], params.length);
    params.push(...search.params);
    where.push(search.sql);
  }
  if (options.from) add("o.created_at >= ?", options.from);
  if (options.to) add("o.created_at < ?", options.to);
  const from = `from commerce.orders o left join commerce.payments p on p.order_id = o.id where ${where.join(" and ")}`;

  const countRows = await query<{ count: string }>(`select count(*)::text as count ${from}`, params);

  const rows = await query<
    OrderRow & { shipment_id: string | null; carrier: string | null; tracking_number: string | null; tracking_url: string | null; label_url: string | null; shipment_status: Shipment["status"] | null }
  >(
    `select o.id::text, o.buyer_id::text, o.artwork_id::text, o.edition_type, o.total_amount::text, o.currency, o.status, o.created_at::text, o.shipping_address, ${timelineColumns("o")},
            s.id::text as shipment_id, s.carrier, s.tracking_number, s.tracking_url, s.label_url, s.status as shipment_status
     from (select o.* ${from} order by o.created_at desc limit $${params.length + 1} offset $${params.length + 2}) o
     left join commerce.shipments s on s.order_id = o.id
     order by o.created_at desc`,
    [...params, options.limit, offset],
  );

  return {
    total: Number(countRows[0]?.count ?? 0),
    items: rows.map((row) => ({
      ...mapOrder(row),
      shipment: row.shipment_id
        ? { id: row.shipment_id, orderId: row.id, carrier: row.carrier ?? undefined, trackingNumber: row.tracking_number ?? undefined, trackingUrl: row.tracking_url ?? undefined, labelUrl: row.label_url ?? undefined, status: row.shipment_status! }
        : null,
    })),
  };
}

export async function listOrdersByIds(ids: string[], client?: PoolClient): Promise<Order[]> {
  if (ids.length === 0) return [];
  const rows = await query<OrderRow>(
    `select id::text, buyer_id::text, artwork_id::text, edition_type,
            total_amount::text, currency, status, created_at::text, shipping_address, ${timelineColumns()}
     from commerce.orders where id = any($1::uuid[])`, [ids], client,
  );
  return rows.map(mapOrder);
}

/**
 * Aggregate figures for Admin's overview. Admin does not query
 * commerce.orders directly — it calls this instead.
 */
/**
 * The one definition of money collected, used by every revenue figure and chart
 * (admin card and trend, artist Received and trend): a successful, unrefunded
 * payment on an order that moved past pending/confirmed, or a cash-on-delivery order
 * that is placed and not cancelled (its payment stays pending until the parcel is
 * handed over, but the sale already stands; a cancelled or refunded one drops out).
 */
export const PAID_ORDER_SQL = `((p.status = 'success' and o.status not in ('pending', 'confirmed'))
  or (p.method = 'cod' and p.status = 'pending' and o.status in ('paid', 'shipped')))`;

/**
 * How long an unpaid order holds its artwork. The artwork is reserved for 15 minutes (RESERVATION_LEASE_MS), so the
 * Stripe session must be closed before that ends or a late payment would find the lease gone: 13 minutes plus the
 * once-a-minute sweep leaves about a minute to spare. An abandoned checkout frees the piece within 15 minutes.
 */
export const CHECKOUT_WINDOW_MINUTES = 13;

type OrderOutcome = { paid: number; cancelled: number };

/**
 * Orders created in each 30 day window, by outcome. An order cancelled after a successful payment counts only as paid, never in
 * both; orders still inside their checkout window have no outcome yet and are in neither.
 */
export async function getOrderOutcomes(now = new Date()): Promise<{ current: OrderOutcome; previous: OrderOutcome }> {
  const windows = outcomeWindows(now);
  const day = `(o.created_at at time zone 'UTC')::date`;
  const cancelled = `o.status = 'cancelled' and p.status is distinct from 'success'`;
  const rows = await query<{ cur_paid: string; cur_cancelled: string; prev_paid: string; prev_cancelled: string }>(
    `select
       (count(*) filter (where ${PAID_ORDER_SQL} and ${day} between $1::date and $2::date))::text as cur_paid,
       (count(*) filter (where ${cancelled} and ${day} between $1::date and $2::date))::text as cur_cancelled,
       (count(*) filter (where ${PAID_ORDER_SQL} and ${day} between $3::date and $4::date))::text as prev_paid,
       (count(*) filter (where ${cancelled} and ${day} between $3::date and $4::date))::text as prev_cancelled
     from commerce.orders o
     left join commerce.payments p on p.order_id = o.id
     where (o.created_at at time zone 'UTC') >= $3::date`,
    [windows.current.from, windows.current.to, windows.previous.from, windows.previous.to],
  );
  const row = rows[0];
  return {
    current: { paid: Number(row?.cur_paid ?? 0), cancelled: Number(row?.cur_cancelled ?? 0) },
    previous: { paid: Number(row?.prev_paid ?? 0), cancelled: Number(row?.prev_cancelled ?? 0) },
  };
}

/** `outcomes` is the dashboard's 60 day cancelled/paid comparison; the sidebar's badge refresh leaves it out because it is a second scan of the orders. */
export async function getCommerceStats(options: { outcomes?: boolean } = {}): Promise<{ totalOrders: number; revenue: number; paidOrders: number; awaitingPayment: number; statusCounts: Record<string, number>; orderOutcomes: { current: OrderOutcome; previous: OrderOutcome } | null }> {
  const totalsQuery = query<{ total_orders: string; revenue: string | null; paid_orders: string; awaiting_payment: string | null }>(
    `select count(*)::text as total_orders,
            coalesce(sum(o.total_amount) filter (where ${PAID_ORDER_SQL}), 0)::text as revenue,
            (count(*) filter (where ${PAID_ORDER_SQL}))::text as paid_orders,
            coalesce(sum(o.total_amount) filter (
              where o.status = 'pending'
                and o.created_at > now() - interval '${CHECKOUT_WINDOW_MINUTES} minutes'
                and exists (select 1 from commerce.checkout_sessions cs where cs.status = 'open' and cs.order_ids ? o.id::text)
            ), 0)::text as awaiting_payment
     from commerce.orders o
     left join commerce.payments p on p.order_id = o.id`,
  );
  const [rows, statusRows, orderOutcomes] = await Promise.all([
    totalsQuery,
    query<{ status: string; count: string }>(`select status, count(*)::text as count from commerce.orders group by status`),
    options.outcomes ? getOrderOutcomes() : Promise.resolve(null),
  ]);
  return {
    orderOutcomes,
    totalOrders: Number(rows[0]?.total_orders ?? 0),
    revenue: Number(rows[0]?.revenue ?? 0),
    paidOrders: Number(rows[0]?.paid_orders ?? 0),
    awaitingPayment: Number(rows[0]?.awaiting_payment ?? 0),
    statusCounts: Object.fromEntries(statusRows.map((row) => [row.status, Number(row.count)])),
  };
}

type TrendPeriod = "day" | "week" | "month";

/**
 * Revenue per bucket with every bucket in the range present (0 when nothing was
 * paid), bucketed in UTC. `artworkIds` narrows it to one artist's works.
 */
async function revenueSeries(range: { from: string; to: string; period: TrendPeriod; artworkIds?: string[] }): Promise<{ period: string; amount: number; orders: number }[]> {
  const rows = await query<{ bucket: string; amount: string; orders: string }>(
    `with buckets as (
       select generate_series(date_trunc($3, $1::date::timestamp), date_trunc($3, $2::date::timestamp), ('1 ' || $3)::interval) as bucket
     ), sums as (
       select date_trunc($3, o.created_at at time zone 'UTC') as bucket, sum(o.total_amount) as amount, count(*) as orders
       from commerce.orders o
       join commerce.payments p on p.order_id = o.id
       where ${PAID_ORDER_SQL}
         and (o.created_at at time zone 'UTC') >= $1::date
         and (o.created_at at time zone 'UTC') < $2::date + interval '1 day'
         and ($4::uuid[] is null or o.artwork_id = any($4::uuid[]))
       group by 1
     )
     select to_char(b.bucket, 'YYYY-MM-DD') as bucket, coalesce(s.amount, 0)::text as amount, coalesce(s.orders, 0)::text as orders
     from buckets b left join sums s on s.bucket = b.bucket
     order by b.bucket`,
    [range.from, range.to, range.period, range.artworkIds ?? null],
  );
  return rows.map((row) => ({ period: row.bucket, amount: Number(row.amount), orders: Number(row.orders) }));
}

export function getRevenueTrend(range: { from: string; to: string; period: TrendPeriod }): Promise<{ period: string; amount: number; orders: number }[]> {
  return revenueSeries(range);
}

/** Best-selling artworks by paid revenue in a date range (inclusive UTC days), for Admin's Top sellers. */
// ponytail: top 100 artworks by revenue only; both rankings are computed from these, so they are exact unless more than 100 artworks sold in the range (a cheap high-volume piece could then miss the by-orders list).
export async function getTopSellingArtworks(range: { from: string; to: string; limit: number }): Promise<{ artworkId: string; revenue: number; orders: number }[]> {
  const rows = await query<{ artwork_id: string; revenue: string; orders: string }>(
    `select o.artwork_id::text, sum(o.total_amount)::text as revenue, count(*)::text as orders
     from commerce.orders o
     join commerce.payments p on p.order_id = o.id
     where ${PAID_ORDER_SQL}
       and (o.created_at at time zone 'UTC') >= $1::date
       and (o.created_at at time zone 'UTC') < $2::date + interval '1 day'
     group by o.artwork_id
     order by sum(o.total_amount) desc, count(*) desc
     limit $3`,
    [range.from, range.to, range.limit],
  );
  return rows.map((row) => ({ artworkId: row.artwork_id, revenue: Number(row.revenue), orders: Number(row.orders) }));
}

/** The two 30 day windows (inclusive UTC dates) the dashboard compares: today and the 29 days before, and the 30 days before those. */
export function outcomeWindows(now: Date): { current: { from: string; to: string }; previous: { from: string; to: string } } {
  const day = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset)).toISOString().slice(0, 10);
  return { current: { from: day(29), to: day(0) }, previous: { from: day(59), to: day(30) } };
}

/**
 * Per-artist earnings aggregate (§4.7 of the defect audit). Artist
 * ownership is resolved over HTTP, same as listArtistOrders below — Commerce
 * never reads artist_artwork.* directly. See the ArtistEarnings contract
 * type for why "received" means "payment succeeded, not refunded" rather
 * than an actual payout/settlement signal: this system has no payout
 * integration to report on.
 */
export async function getArtistEarnings(
  artistId: string,
  options: { period: "day" | "week" | "month"; from: string; to: string },
): Promise<ArtistEarnings> {
  const { items: artworks } = await requestInternalService<{ items: { id: string }[] }>(
    "artist-artwork",
    `/v1/artist-artwork/artist/artworks?artistId=${encodeURIComponent(artistId)}`,
  );
  const artworkIds = artworks.map((a) => a.id);
  const empty: ArtistEarnings = {
    artistId, currency: "USD", period: options.period, from: options.from, to: options.to,
    received: 0, pendingPayment: 0, refunded: 0,
    orderCounts: { processing: 0, shipped: 0, completed: 0, cancelled: 0, refunded: 0 },
    trend: [],
  };
  if (artworkIds.length === 0) return empty;

  const totals = await query<{
    received: string | null; pending_payment: string | null; refunded: string | null;
    processing: string; shipped: string; completed: string; cancelled: string; refunded_count: string;
  }>(
    // Order status never changes on a refund (charge.refunded only marks
    // the payment row) — a refunded order otherwise reads as "paid" or
    // "completed" forever. So `refunded` here takes precedence over the
    // order-status bucket, making the five counts mutually exclusive and
    // summable to the total, as the audit's own Orders metric expects.
    //
    // `to` is a date-only string (defaults to "today"), so the upper bound
    // must be end-of-day, not midnight — `< to::timestamptz` silently
    // excluded every order placed today until the next day's default `to`
    // rolled forward.
    `select
       coalesce(sum(o.total_amount) filter (where ${PAID_ORDER_SQL}), 0)::text as received,
       -- Pending payment = money was taken but the order never advanced past
       -- pending/confirmed (a fault somewhere in the flow). Abandoned or
       -- cancelled checkouts are not pending payment. Keep in sync with
       -- listArtistOrders' filter so the card total matches its list.
       coalesce(sum(o.total_amount) filter (where p.status = 'success' and o.status in ('pending', 'confirmed')), 0)::text as pending_payment,
       coalesce(sum(o.total_amount) filter (where p.status = 'refunded'), 0)::text as refunded,
       count(*) filter (where p.status is distinct from 'refunded' and o.status in ('pending', 'confirmed', 'paid'))::text as processing,
       count(*) filter (where p.status is distinct from 'refunded' and o.status = 'shipped')::text as shipped,
       count(*) filter (where p.status is distinct from 'refunded' and o.status = 'completed')::text as completed,
       count(*) filter (where p.status is distinct from 'refunded' and o.status = 'cancelled')::text as cancelled,
       count(*) filter (where p.status = 'refunded')::text as refunded_count
     from commerce.orders o
     left join commerce.payments p on p.order_id = o.id
     where o.artwork_id = any($1::uuid[]) and o.created_at >= $2::timestamptz and o.created_at < $3::date + interval '1 day'`,
    [artworkIds, options.from, options.to],
  );

  const trend = (await revenueSeries({ from: options.from, to: options.to, period: options.period, artworkIds })).map((point) => ({ period: point.period, net: point.amount }));

  const row = totals[0];
  return {
    artistId, currency: "USD", period: options.period, from: options.from, to: options.to,
    received: Number(row?.received ?? 0),
    pendingPayment: Number(row?.pending_payment ?? 0),
    refunded: Number(row?.refunded ?? 0),
    orderCounts: {
      processing: Number(row?.processing ?? 0),
      shipped: Number(row?.shipped ?? 0),
      completed: Number(row?.completed ?? 0),
      cancelled: Number(row?.cancelled ?? 0),
      refunded: Number(row?.refunded_count ?? 0),
    },
    trend,
  };
}

/**
 * Top-selling artwork for one artist (§4.7's Artwork performance metric).
 * "Sold" is gated on order.status = 'completed' — the buyer actually
 * confirmed receipt, the strongest signal this system has of a genuine
 * sale (paid/shipped orders can still fail delivery or get refunded).
 */
export async function getArtistTopSellingArtworks(
  artistId: string,
  options: { from: string; to: string; limit: number },
): Promise<{ artworkId: string; salesCount: number; revenue: number; lastSoldAt: string }[]> {
  const { items: artworks } = await requestInternalService<{ items: { id: string }[] }>(
    "artist-artwork",
    `/v1/artist-artwork/artist/artworks?artistId=${encodeURIComponent(artistId)}`,
  );
  const artworkIds = artworks.map((a) => a.id);
  if (artworkIds.length === 0) return [];

  // Ordered by most recent sale first (not just sales count) so the
  // gateway's Artwork performance table can surface what just sold —
  // the signal an artist actually wants to glance at — ahead of a
  // best-seller from months ago.
  const rows = await query<{ artwork_id: string; sales_count: string; revenue: string; last_sold_at: string }>(
    `select artwork_id::text, count(*)::text as sales_count, sum(total_amount)::text as revenue,
            max(created_at)::text as last_sold_at
     from commerce.orders
     where artwork_id = any($1::uuid[]) and status = 'completed'
       and created_at >= $2::timestamptz and created_at < $3::date + interval '1 day'
     group by artwork_id
     order by max(created_at) desc
     limit $4`,
    [artworkIds, options.from, options.to, options.limit],
  );
  return rows.map((row) => ({
    artworkId: row.artwork_id,
    salesCount: Number(row.sales_count),
    revenue: Number(row.revenue),
    lastSoldAt: row.last_sold_at,
  }));
}

/** Paid order count and total spent per buyer (auth user id). Only paid, shipped and completed orders count; buyers without any are absent. */
export async function getBuyerStats(buyerIds: string[]): Promise<{ buyerId: string; orderCount: number; totalSpent: number }[]> {
  if (buyerIds.length === 0) return [];
  const rows = await query<{ buyer_id: string; order_count: string; total_spent: string }>(
    `select buyer_id::text, count(*)::text as order_count, coalesce(sum(total_amount), 0)::text as total_spent
     from commerce.orders where buyer_id = any($1::uuid[]) and status in ('paid', 'shipped', 'completed') group by buyer_id`,
    [buyerIds],
  );
  return rows.map((r) => ({ buyerId: r.buyer_id, orderCount: Number(r.order_count), totalSpent: Number(r.total_spent) }));
}
