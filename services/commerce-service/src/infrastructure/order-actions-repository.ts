import type { Artwork, Order, Review, Shipment, ShipmentTracking } from "@atelier/contracts";
import { query, transaction, type PoolClient } from "@atelier/persistence";
import { requestInternalService } from "@atelier/config/service-client";
import { mapOrder, timelineColumns, type OrderRow } from "./order-row.ts";
import { writeOutboxEvent } from "@atelier/events";
import { getArtistOrigin } from "./shipping-repository.ts";
import { PAID_ORDER_SQL } from "./order-repository.ts";
import { resolveWaybill } from "../domain/waybill.ts";
import { getTrackingStatus } from "./shippo-client.ts";
import { returnRefusal, type ReturnRefusal } from "../domain/order-completion.ts";

const SCHEMA = "commerce";


/**
 * Artist ownership of an artwork is Artist & Artwork's data — resolved here
 * over HTTP rather than by joining artist_artwork.artworks from Commerce.
 *
 * `paymentFilter` mirrors the three buckets getArtistEarnings reports
 * ("received" / "pendingPayment" / "refunded") so the Analytics page's KPI
 * cards can link straight to the orders behind each total, the same way
 * the admin dashboard's StatusBreakdown links into /admin/orders.
 */
export async function listArtistOrders(artistId: string, paymentFilter?: "received" | "pendingPayment" | "refunded", correlationId?: string) {
  const { items: artworks } = await requestInternalService<{ items: { id: string }[] }>(
    "artist-artwork",
    `/v1/artist-artwork/artist/artworks?artistId=${encodeURIComponent(artistId)}`,
    { correlationId },
  );
  const artworkIds = artworks.map((a) => a.id);
  if (artworkIds.length === 0) return [];

  const paymentCondition =
    paymentFilter === "received" ? `and ${PAID_ORDER_SQL}`
    : paymentFilter === "pendingPayment" ? "and p.status = 'success' and o.status in ('pending', 'confirmed')"
    : paymentFilter === "refunded" ? "and p.status = 'refunded'"
    : "";

  const rows = await query<
    OrderRow & { shipment_id: string | null; carrier: string | null; tracking_number: string | null; tracking_url: string | null; label_url: string | null; shipment_status: Shipment["status"] | null; payment_status: string | null }
  >(
    `select o.id::text, o.buyer_id::text, o.artwork_id::text, o.edition_type, o.total_amount::text, o.currency, o.status, o.created_at::text, o.shipping_address, ${timelineColumns("o")},
            s.id::text as shipment_id, s.carrier, s.tracking_number, s.tracking_url, s.label_url, s.status as shipment_status,
            p.status as payment_status
     from commerce.orders o
     left join commerce.shipments s on s.order_id = o.id
     left join commerce.payments p on p.order_id = o.id
     where o.artwork_id = any($1::uuid[]) ${paymentCondition}
     order by o.created_at desc`,
    [artworkIds],
  );
  return rows.map((row) => ({
    ...mapOrder(row),
    paymentStatus: row.payment_status,
    shipment: row.shipment_id
      ? { id: row.shipment_id, orderId: row.id, carrier: row.carrier ?? undefined, trackingNumber: row.tracking_number ?? undefined, trackingUrl: row.tracking_url ?? undefined, labelUrl: row.label_url ?? undefined, status: row.shipment_status! }
      : null,
  }));
}

/**
 * The waybill (carrier/tracking, now also a tracking URL and label) is no
 * longer supplied by the caller — resolveWaybill() gets a real Shippo label
 * when possible and a simulated one otherwise (see domain/waybill.ts). This
 * function already had the order and artwork loaded for the ownership
 * check, so it resolves the waybill right here rather than making the
 * route re-fetch the same data.
 */
export async function shipOrder(orderId: string, artistId: string, correlationId: string): Promise<Shipment | null> {
  const orders = await query<{ id: string; artwork_id: string; shipping_address: Order["shippingAddress"] }>(
    `select o.id::text, o.artwork_id::text, o.shipping_address from commerce.orders o
     where o.id::text = $1 and o.status in ('paid', 'shipped', 'completed')
       and exists (select 1 from commerce.payments p where p.order_id=o.id and (p.status='success' or (p.method='cod' and p.status='pending')))
       and not exists (select 1 from commerce.checkout_sessions cs where cs.order_ids ? o.id::text
         and (cs.status <> 'completed' or cs.inventory_synced_at is null))`, [orderId],
  );
  if (!orders[0]) return null;

  const artwork = await requestInternalService<Artwork>(
    "artist-artwork",
    `/v1/artist-artwork/artworks/${encodeURIComponent(orders[0].artwork_id)}`,
  ).catch(() => null);
  if (!artwork || artwork.artistId !== artistId) return null;

  // Already shipped (a double click, a retry, an order completed by shipping): hand back the shipment we made. Shipping
  // twice must not buy a second label or change the tracking number the buyer was shown.
  const existing = await query<{ id: string; carrier: string | null; tracking_number: string | null; tracking_url: string | null; label_url: string | null; status: Shipment["status"] }>(
    `select id::text, carrier, tracking_number, tracking_url, label_url, status from commerce.shipments where order_id = $1::uuid`,
    [orderId],
  );
  if (existing[0]) {
    const found = existing[0];
    return { id: found.id, orderId, carrier: found.carrier ?? undefined, trackingNumber: found.tracking_number ?? undefined, trackingUrl: found.tracking_url ?? undefined, labelUrl: found.label_url ?? undefined, status: found.status } as Shipment;
  }

  const address = orders[0].shipping_address;
  const origin = await getArtistOrigin(artistId);
  const waybill = await resolveWaybill(
    orderId,
    { widthCm: artwork.widthCm, heightCm: artwork.heightCm, packageWeightGrams: artwork.packageWeightGrams },
    { name: origin.displayName ?? "Artist", postalCode: origin.postalCode, country: origin.country, phone: origin.phone, email: origin.email, state: origin.state },
    { name: address.fullName, street1: address.address, city: address.city, postalCode: address.postalCode ?? "", country: address.country ?? "", phone: address.phone, state: address.state },
  );

  return transaction(async (client) => {
    const shipment = await client.query<{ id: string }>(
      `insert into commerce.shipments (order_id, carrier, tracking_number, tracking_url, label_url, status) values ($1::uuid, $2, $3, $4, $5, 'in_transit')
       on conflict (order_id) do update set carrier = excluded.carrier, tracking_number = excluded.tracking_number, tracking_url = excluded.tracking_url, label_url = excluded.label_url, status = 'in_transit', updated_at = now() returning id::text`,
      [orderId, waybill.carrier, waybill.trackingNumber, waybill.trackingUrl ?? null, waybill.labelUrl ?? null],
    );
    if (!shipment.rows[0]) return null;
    // paid -> shipped, once: shipped_at (the start of the 48 h auto-complete clock) is never overwritten, and an order that is
    // already shipped or completed is left exactly as it is. The buyer completes it, or the sweep does (see below).
    await client.query(`update commerce.orders set status = 'shipped', shipped_at = coalesce(shipped_at, now()), updated_at = now() where id::text = $1 and status = 'paid'`, [orderId]);
    // Re-shipping (updated tracking info) legitimately re-emits — Admin's
    // update is a plain overwrite, so a repeat event is harmless.
    await writeOutboxEvent(client, SCHEMA, {
      type: "OrderShipped",
      aggregateId: orderId,
      correlationId,
      payload: { orderId, shipmentId: shipment.rows[0].id, carrier: waybill.carrier, trackingNumber: waybill.trackingNumber },
    });
    return { id: shipment.rows[0].id, orderId, carrier: waybill.carrier, trackingNumber: waybill.trackingNumber, trackingUrl: waybill.trackingUrl, labelUrl: waybill.labelUrl, status: "in_transit" as const };
  });
}

/**
 * The carrier column stores a human label like "USPS Ground Advantage"
 * (see purchaseLabel in shippo-client.ts) — Shippo's tracking endpoint wants
 * just the lowercase carrier slug ("usps"), which is always its first word.
 */
function carrierSlug(carrier: string): string {
  return carrier.split(" ")[0]?.toLowerCase() ?? carrier.toLowerCase();
}

/**
 * Ownership is checked here rather than trusted from the caller: a buyer
 * may only look up their own order, an artist only one for their own
 * artwork (same cross-service check shipOrder already does).
 */
export async function getOrderTrackingStatus(orderId: string, requester: { buyerId?: string; artistId?: string }): Promise<ShipmentTracking | null> {
  const rows = await query<{ buyer_id: string; artwork_id: string; carrier: string | null; tracking_number: string | null }>(
    `select o.buyer_id::text, o.artwork_id::text, s.carrier, s.tracking_number
     from commerce.orders o
     left join commerce.shipments s on s.order_id = o.id
     where o.id::text = $1`,
    [orderId],
  );
  const row = rows[0];
  if (!row || !row.carrier || !row.tracking_number) return null;

  if (requester.buyerId) {
    if (row.buyer_id !== requester.buyerId) return null;
  } else if (requester.artistId) {
    const artwork = await requestInternalService<Artwork>(
      "artist-artwork",
      `/v1/artist-artwork/artworks/${encodeURIComponent(row.artwork_id)}`,
    ).catch(() => null);
    if (!artwork || artwork.artistId !== requester.artistId) return null;
  } else {
    return null;
  }

  return getTrackingStatus(carrierSlug(row.carrier), row.tracking_number);
}

const ORDER_COLUMNS = `id::text, buyer_id::text, artwork_id::text, edition_type, total_amount::text, currency, status, created_at::text, shipping_address, ${timelineColumns()}`;

/** Cash on delivery: the money is collected when the order completes, so its pending payment becomes a success then. */
async function markCodCollected(client: PoolClient, orderIds: string[]): Promise<void> {
  if (orderIds.length === 0) return;
  await client.query(`update commerce.payments set status = 'success', updated_at = now() where order_id = any($1::uuid[]) and method = 'cod' and status = 'pending'`, [orderIds]);
}

/**
 * The buyer's "Mark as received": shipped -> completed. An order that is already completed (a double click, or the sweep got
 * there first) answers with itself and emits nothing; someone else's order, or one that is not shipped yet, answers null.
 */
export async function confirmReceived(orderId: string, buyerId: string, correlationId: string): Promise<Order | null> {
  return transaction(async (client) => {
    const done = await client.query<OrderRow>(
      `update commerce.orders set status = 'completed', completed_at = now(), updated_at = now()
       where id::text = $1 and buyer_id = $2::uuid and status = 'shipped'
       returning ${ORDER_COLUMNS}`,
      [orderId, buyerId],
    );
    if (done.rows[0]) {
      await markCodCollected(client, [orderId]);
      await writeOutboxEvent(client, SCHEMA, { type: "OrderCompleted", aggregateId: orderId, correlationId, payload: { orderId, completedBy: "buyer" } });
      return mapOrder(done.rows[0]);
    }
    const already = await client.query<OrderRow>(
      `select ${ORDER_COLUMNS} from commerce.orders where id::text = $1 and buyer_id = $2::uuid and status = 'completed'`,
      [orderId, buyerId],
    );
    return already.rows[0] ? mapOrder(already.rows[0]) : null;
  });
}

/**
 * The 48 h sweep: every shipped order whose shipped_at is at or before the cutoff completes by itself, unless a return is
 * waiting (requested) or was approved. One OrderCompleted event per order, in the same transaction. Idempotent.
 */
export async function autoCompleteShippedOrders(cutoff: Date, correlationId: string): Promise<string[]> {
  return transaction(async (client) => {
    const done = await client.query<{ id: string }>(
      `update commerce.orders set status = 'completed', completed_at = now(), updated_at = now()
       where status = 'shipped' and shipped_at <= $1 and (return_status is null or return_status = 'rejected')
         and not exists (select 1 from commerce.payments p where p.order_id = commerce.orders.id and p.method = 'cod' and p.status = 'pending')
       returning id::text`,
      [cutoff],
    );
    for (const { id } of done.rows) {
      await writeOutboxEvent(client, SCHEMA, { type: "OrderCompleted", aggregateId: id, correlationId, payload: { orderId: id, completedBy: "system" } });
    }
    return done.rows.map((row) => row.id);
  });
}

/** A buyer asks to return an order (see returnRefusal for when). The order row is locked so two clicks cannot both succeed. */
export async function requestReturn(
  orderId: string,
  buyerId: string,
  reason: string,
  correlationId: string,
  now: Date = new Date(),
): Promise<{ order: Order } | { refusal: ReturnRefusal | "NOT_FOUND" }> {
  return transaction(async (client) => {
    const found = await client.query<OrderRow>(
      `select ${ORDER_COLUMNS} from commerce.orders where id::text = $1 and buyer_id = $2::uuid for update`,
      [orderId, buyerId],
    );
    const row = found.rows[0];
    if (!row) return { refusal: "NOT_FOUND" as const };
    const refusal = returnRefusal({ status: row.status, completedAt: row.completed_at ? new Date(row.completed_at) : null, returnStatus: row.return_status ?? null }, now);
    if (refusal) return { refusal };
    const updated = await client.query<OrderRow>(
      `update commerce.orders set return_status = 'requested', updated_at = now() where id::text = $1 returning ${ORDER_COLUMNS}`,
      [orderId],
    );
    await writeOutboxEvent(client, SCHEMA, { type: "ReturnRequested", aggregateId: orderId, correlationId, payload: { orderId, buyerId, reason } });
    return { order: mapOrder(updated.rows[0]!) };
  });
}

/**
 * The admin's answer, recorded only on a return that is waiting for one. Deciding the same way again (a retry) answers with
 * the order; deciding the other way, or with nothing to decide, is refused so the order and the complaint cannot disagree.
 * The refund itself is done in Stripe, not here.
 */
export async function applyReturnDecision(orderId: string, approved: boolean): Promise<{ order: Order } | { refusal: "NO_REQUEST" | "DECIDED_DIFFERENTLY" }> {
  const rows = await query<OrderRow>(
    `update commerce.orders set return_status = case when $2 then 'approved' else 'rejected' end, updated_at = now()
     where id::text = $1 and return_status = 'requested'
     returning ${ORDER_COLUMNS}`,
    [orderId, approved],
  );
  if (rows[0]) {
    if (approved) await query(`update commerce.payments set status = 'refunded', updated_at = now() where order_id = $1::uuid and provider <> 'stripe' and status = 'success'`, [orderId]);
    return { order: mapOrder(rows[0]) };
  }
  const [current] = await query<OrderRow>(`select ${ORDER_COLUMNS} from commerce.orders where id::text = $1`, [orderId]);
  if (current?.return_status === (approved ? "approved" : "rejected")) return { order: mapOrder(current) };
  return { refusal: current?.return_status ? "DECIDED_DIFFERENTLY" : "NO_REQUEST" };
}

export async function saveReview(input: { orderId: string; buyerId: string; rating: number; comment?: string }): Promise<Review | null> {
  const rows = await query<{ id: string }>(
    `select id::text from commerce.orders where id::text = $1 and buyer_id = $2::uuid and status = 'completed'`,
    [input.orderId, input.buyerId],
  );
  if (!rows[0]) return null;
  const review = await query<{ id: string }>(
    `insert into commerce.reviews (order_id, buyer_id, rating, comment) values ($1::uuid, $2::uuid, $3, $4)
     on conflict (order_id) do update set rating = excluded.rating, comment = excluded.comment, updated_at = now() returning id::text`,
    [input.orderId, input.buyerId, input.rating, input.comment ?? null],
  );
  return review[0] ? { id: review[0].id, orderId: input.orderId, buyerId: input.buyerId, rating: input.rating, ...(input.comment ? { comment: input.comment } : {}) } : null;
}
