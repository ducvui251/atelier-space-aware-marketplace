import type { ArtistEarnings, Order, Shipment } from "@atelier/contracts";
import { query } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";

type OrderRow = { id: string; buyer_id: string; artwork_id: string; edition_type: Order["editionType"]; total_amount: string; currency: string; status: Order["status"]; created_at: string; shipping_address: Order["shippingAddress"] };

function mapOrder(row: OrderRow): Order {
  return { id: row.id, buyerId: row.buyer_id, artworkId: row.artwork_id, editionType: row.edition_type, totalAmount: Number(row.total_amount), currency: row.currency, status: row.status, createdAt: row.created_at, shippingAddress: row.shipping_address };
}

/**
 * Includes the shipment (carrier/tracking/status), same left-join shape as
 * listArtistOrders — the buyer is the other side of the same shipment and
 * had no way to see their own tracking number before this.
 */
export async function listOrders(buyerId: string): Promise<(Order & { shipment: Shipment | null })[]> {
  const rows = await query<
    OrderRow & { shipment_id: string | null; carrier: string | null; tracking_number: string | null; tracking_url: string | null; label_url: string | null; shipment_status: Shipment["status"] | null }
  >(
    `select o.id::text, o.buyer_id::text, o.artwork_id::text, o.edition_type, o.total_amount::text, o.currency, o.status, o.created_at::text, o.shipping_address,
            s.id::text as shipment_id, s.carrier, s.tracking_number, s.tracking_url, s.label_url, s.status as shipment_status
     from commerce.orders o
     left join commerce.shipments s on s.order_id = o.id
     where o.buyer_id = $1::uuid order by o.created_at desc`, [buyerId],
  );
  return rows.map((row) => ({
    ...mapOrder(row),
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
export async function listAllOrdersForAdmin(options: { status?: Order["status"]; page: number; limit: number }): Promise<{ items: (Order & { shipment: Shipment | null })[]; total: number }> {
  const offset = (options.page - 1) * options.limit;

  // Two separate queries, each with its own placeholder numbering — a
  // shared "where o.status = $3" string used to work for the rows query
  // (limit/offset/status → $1/$2/$3) but broke the count query, which only
  // ever binds one param and needs that same filter at $1. Caught live: the
  // status filter 500'd every time (Postgres: "$3" with a 1-element params
  // array).
  const countWhere = options.status ? "where status = $1" : "";
  const countRows = await query<{ count: string }>(
    `select count(*)::text as count from commerce.orders ${countWhere}`,
    options.status ? [options.status] : [],
  );

  const rowsWhere = options.status ? "where o.status = $3" : "";
  const rowsParams: unknown[] = options.status ? [options.limit, offset, options.status] : [options.limit, offset];
  const rows = await query<
    OrderRow & { shipment_id: string | null; carrier: string | null; tracking_number: string | null; tracking_url: string | null; label_url: string | null; shipment_status: Shipment["status"] | null }
  >(
    `select o.id::text, o.buyer_id::text, o.artwork_id::text, o.edition_type, o.total_amount::text, o.currency, o.status, o.created_at::text, o.shipping_address,
            s.id::text as shipment_id, s.carrier, s.tracking_number, s.tracking_url, s.label_url, s.status as shipment_status
     from commerce.orders o
     left join commerce.shipments s on s.order_id = o.id
     ${rowsWhere}
     order by o.created_at desc
     limit $1 offset $2`,
    rowsParams,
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

export async function listOrdersByIds(ids: string[]): Promise<Order[]> {
  if (ids.length === 0) return [];
  const rows = await query<OrderRow>(
    `select id::text, buyer_id::text, artwork_id::text, edition_type,
            total_amount::text, currency, status, created_at::text, shipping_address
     from commerce.orders where id = any($1::uuid[])`, [ids],
  );
  return rows.map(mapOrder);
}

/**
 * Aggregate figures for Admin's overview. Admin does not query
 * commerce.orders directly — it calls this instead.
 */
export async function getCommerceStats(): Promise<{ totalOrders: number; revenue: number }> {
  const rows = await query<{ total_orders: string; revenue: string | null }>(
    `select count(*)::text as total_orders,
            coalesce(sum(total_amount) filter (where status <> 'cancelled'), 0)::text as revenue
     from commerce.orders`,
  );
  return { totalOrders: Number(rows[0]?.total_orders ?? 0), revenue: Number(rows[0]?.revenue ?? 0) };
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
       coalesce(sum(o.total_amount) filter (where p.status = 'success' and o.status not in ('pending', 'confirmed')), 0)::text as received,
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

  const trendRows = await query<{ bucket: string; net: string | null }>(
    `select date_trunc($4, o.created_at)::text as bucket,
            coalesce(sum(o.total_amount) filter (where p.status = 'success'), 0)::text as net
     from commerce.orders o
     left join commerce.payments p on p.order_id = o.id
     where o.artwork_id = any($1::uuid[]) and o.created_at >= $2::timestamptz and o.created_at < $3::date + interval '1 day'
     group by bucket order by bucket`,
    [artworkIds, options.from, options.to, options.period],
  );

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
    trend: trendRows.map((t) => ({ period: t.bucket, net: Number(t.net ?? 0) })),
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
