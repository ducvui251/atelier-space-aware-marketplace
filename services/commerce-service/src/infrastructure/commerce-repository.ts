import type { EditionType, Order, PaymentMethod } from "@atelier/contracts";
import { query, transaction, type PoolClient } from "@atelier/persistence";
import { writeOutboxEvent } from "@atelier/events";

const SCHEMA = "commerce";

interface CheckoutItem { artworkId: string; editionType: EditionType; totalAmount: number; currency: string; title: string; /** Set only when a storewide sale applied: the pre-sale price and the percent taken off. */ listPrice?: number; discountPercent?: number; }

export interface IdempotencyRecord { requestHash: string; orderIds: string[]; }

/**
 * The artwork reservation lease (15m, artist-artwork-service) is shorter
 * than the Stripe checkout session lifetime (30m, Stripe's own floor - see
 * CHECKOUT_SESSION_LIFETIME_SECONDS in stripe-client.ts), so a released
 * reservation can make an artwork look "available" again while the buyer's
 * earlier order/session for it is still open. Without this check, checkout
 * would happily create a second order + reservation + Stripe session for
 * the same buyer/artwork pair, leaving both pending side by side until
 * each eventually expires on its own. Scoped to the same buyer only - a
 * different buyer racing for the same artwork is a real, allowed contest.
 */
export async function findPendingOrderArtworkIds(buyerId: string, artworkIds: string[], client?: PoolClient): Promise<string[]> {
  if (artworkIds.length === 0) return [];
  const rows = await query<{ artwork_id: string }>(
    `select distinct artwork_id::text from commerce.orders where buyer_id = $1::uuid and artwork_id = any($2::uuid[]) and status = 'pending'`,
    [buyerId, artworkIds], client,
  );
  return rows.map((row) => row.artwork_id);
}

/**
 * Explicit idempotency-key persistence with request-body mismatch
 * detection (MICROSERVICE_100_PLAN.md section 9.3) — distinct from the
 * per-item ON CONFLICT below, which only guards against duplicate order
 * *rows*, not a key reused for a materially different request.
 */
export async function getIdempotencyRecord(buyerId: string, idempotencyKey: string, client?: PoolClient): Promise<IdempotencyRecord | null> {
  const rows = await query<{ request_hash: string; order_ids: string[] }>(
    `select request_hash, order_ids from commerce.checkout_idempotency where buyer_id = $1::uuid and idempotency_key = $2`,
    [buyerId, idempotencyKey], client,
  );
  return rows[0] ? { requestHash: rows[0].request_hash, orderIds: rows[0].order_ids } : null;
}

export async function saveIdempotencyRecord(buyerId: string, idempotencyKey: string, requestHash: string, orderIds: string[], client?: PoolClient): Promise<void> {
  await query(
    `insert into commerce.checkout_idempotency (buyer_id, idempotency_key, request_hash, order_ids)
     values ($1::uuid, $2, $3, $4::jsonb)
     on conflict (buyer_id, idempotency_key) do nothing`,
    [buyerId, idempotencyKey, requestHash, JSON.stringify(orderIds)], client,
  );
}

/**
 * Creates orders + payments in `pending` state and clears the cart —
 * payment happens on Stripe's hosted Checkout page next, not here. See
 * `saveCheckoutSession` / `confirmCheckoutSession` for the rest of the flow.
 */
export async function persistPendingCheckout(input: {
  buyerId: string;
  items: CheckoutItem[];
  shippingAddress: Order["shippingAddress"];
  method: PaymentMethod;
  idempotencyKey: string;
  provider?: "stripe" | "momo" | "sepay" | "cod";
}, correlationId: string, existingClient?: PoolClient): Promise<Order[]> {
  return transaction(async (client) => {
    const orders: Order[] = [];
    for (const item of input.items) {
      const order = await client.query<{ id: string; created_at: string }>(
        `insert into commerce.orders (buyer_id, artwork_id, edition_type, total_amount, currency, status, shipping_address, idempotency_key, list_price, discount_percent)
         values ($1::uuid, $2::uuid, $3, $4, $5, 'pending', $6::jsonb, $7, $8, $9)
         on conflict (buyer_id, idempotency_key) do nothing
         returning id::text, created_at::text`,
        [input.buyerId, item.artworkId, item.editionType, item.totalAmount, item.currency, JSON.stringify(input.shippingAddress), `${input.idempotencyKey}:${item.artworkId}`, item.listPrice ?? null, item.discountPercent ?? null],
      );
      if (!order.rows[0]) continue;
      await client.query(
        `insert into commerce.payments (order_id, provider, amount, method, status)
         values ($1::uuid, $4, $2, $3, 'pending')`, [order.rows[0].id, item.totalAmount, input.method, input.provider ?? "stripe"],
      );
      await client.query(
        `delete from commerce.cart_items where buyer_id = $1::uuid and artwork_id = $2::uuid`, [input.buyerId, item.artworkId],
      );
      // Only reached when the order row was actually inserted (not an
      // idempotent no-op above), so a checkout retry never double-emits.
      await writeOutboxEvent(client, SCHEMA, {
        type: "OrderCreated",
        aggregateId: order.rows[0].id,
        correlationId,
        payload: { orderId: order.rows[0].id, buyerId: input.buyerId, artworkId: item.artworkId, amount: item.totalAmount, currency: item.currency },
      });
      orders.push({ id: order.rows[0].id, buyerId: input.buyerId, artworkId: item.artworkId, editionType: item.editionType, totalAmount: item.totalAmount, currency: item.currency, status: "pending", createdAt: order.rows[0].created_at, shippingAddress: input.shippingAddress });
    }
    return orders;
  }, existingClient);
}

/** `stripeSessionId` is the provider-prefixed session key: cs_... (Stripe), momo_..., bank_..., cod_.... */
export async function saveCheckoutSession(input: { stripeSessionId: string; buyerId: string; orderIds: string[]; reservationIds: string[]; provider?: string; paymentUrl?: string; amountVnd?: number }, client?: PoolClient): Promise<void> {
  await query(
    `insert into commerce.checkout_sessions (stripe_session_id, buyer_id, order_ids, reservation_ids, provider, payment_url, amount_vnd)
     values ($1, $2::uuid, $3::jsonb, $4::jsonb, $5, $6, $7)`,
    [input.stripeSessionId, input.buyerId, JSON.stringify(input.orderIds), JSON.stringify(input.reservationIds), input.provider ?? "stripe", input.paymentUrl ?? null, input.amountVnd ?? null], client,
  );
}

export interface CheckoutSessionRecord { buyerId: string; orderIds: string[]; reservationIds: string[]; status: "open" | "completed" | "expired"; provider: string; paymentUrl: string | null; amountVnd: number | null; createdAt: Date; }

export async function getCheckoutSession(stripeSessionId: string, client?: PoolClient): Promise<CheckoutSessionRecord | null> {
  const rows = await query<{ buyer_id: string; order_ids: string[]; reservation_ids: string[]; status: CheckoutSessionRecord["status"]; provider: string; payment_url: string | null; amount_vnd: string | null; created_at: Date }>(
    `select buyer_id, order_ids, reservation_ids, status, provider, payment_url, amount_vnd, created_at from commerce.checkout_sessions where stripe_session_id = $1`,
    [stripeSessionId], client,
  );
  return rows[0] ? { buyerId: rows[0].buyer_id, orderIds: rows[0].order_ids, reservationIds: rows[0].reservation_ids, status: rows[0].status, provider: rows[0].provider, paymentUrl: rows[0].payment_url, amountVnd: rows[0].amount_vnd === null ? null : Number(rows[0].amount_vnd), createdAt: rows[0].created_at } : null;
}

/**
 * Ownership-scoped lookup for the explicit-cancel path (Stripe's own
 * cancel_url, i.e. the buyer clicked "Back" on the hosted page instead of
 * paying) - same shape as findOpenCheckoutSessionByOrder, just keyed by
 * session id since that's what cancel_url carries.
 */
export async function findOpenCheckoutSessionForBuyer(stripeSessionId: string, buyerId: string): Promise<{ orderIds: string[] } | null> {
  const rows = await query<{ order_ids: string[] }>(
    `select order_ids from commerce.checkout_sessions where stripe_session_id = $1 and buyer_id = $2::uuid and status = 'open'`,
    [stripeSessionId, buyerId],
  );
  return rows[0] ? { orderIds: rows[0].order_ids } : null;
}

/**
 * Looks up the still-open Stripe session a buyer abandoned mid-checkout, so
 * they can be sent back to finish paying instead of the order sitting
 * pending with no way back in (the only other outcome was waiting for
 * checkout.session.expired to cancel it). Scoped to `buyerId` via the
 * session's own `buyer_id` column - same ownership-check shape as
 * confirmReceived/saveReview in order-actions-repository.ts - so this can't
 * be used to fetch another buyer's checkout link.
 */
export async function findOpenCheckoutSessionByOrder(orderId: string, buyerId: string, client?: PoolClient): Promise<{ stripeSessionId: string; provider: string; paymentUrl: string | null } | null> {
  const rows = await query<{ stripe_session_id: string; provider: string; payment_url: string | null }>(
    `select stripe_session_id, provider, payment_url from commerce.checkout_sessions where order_ids ? $1 and buyer_id = $2::uuid and status = 'open'`,
    [orderId, buyerId], client,
  );
  return rows[0] ? { stripeSessionId: rows[0].stripe_session_id, provider: rows[0].provider, paymentUrl: rows[0].payment_url } : null;
}

/**
 * Marks every order/payment in the session paid, in one transaction, only
 * if the session isn't already completed — safe to call more than once
 * (e.g. the buyer reloading the success page) without double-applying.
 * A provider-confirmed late payment reopens inventory reconciliation after local expiry.
 */
export async function confirmCheckoutSession(stripeSessionId: string, correlationId: string, existingClient?: PoolClient, opts: { codPending?: boolean } = {}): Promise<{ orderIds: string[]; reservationIds: string[] } | null> {
  return transaction(async (client) => {
    const session = await client.query<{ order_ids: string[]; reservation_ids: string[] }>(
      `update commerce.checkout_sessions set status = 'completed', inventory_synced_at = null, inventory_attempts = 0, inventory_error = null
       where stripe_session_id = $1 and status in ('open', 'expired')
       returning order_ids, reservation_ids`,
      [stripeSessionId],
    );
    if (!session.rows[0]) return null;
    const { order_ids: orderIds, reservation_ids: reservationIds } = session.rows[0];
    await client.query(
      `update commerce.orders set status = 'paid', updated_at = now() where id = any($1::uuid[])`,
      [orderIds],
    );
    // COD: the order is released to the artist as paid, but the cash is only collected at delivery (see confirmReceived), so the payment stays pending.
    if (opts.codPending) return { orderIds, reservationIds };
    const paid = await client.query<{ payment_id: string; order_id: string; amount: string; currency: string; buyer_id: string; artwork_id: string }>(
      `update commerce.payments p set status = 'success', provider_payment_id = $2, updated_at = now()
       from commerce.orders o
       where p.order_id = any($1::uuid[]) and o.id = p.order_id
       returning p.id as payment_id, p.order_id, p.amount::text, o.currency, o.buyer_id::text, o.artwork_id::text`,
      [orderIds, stripeSessionId],
    );
    // Only reached once (this whole transaction is guarded by the `status
    // = 'open'` check above), so a buyer reloading the success page never
    // re-triggers this.
    for (const row of paid.rows) {
      await writeOutboxEvent(client, SCHEMA, {
        type: "PaymentSucceeded",
        aggregateId: row.order_id,
        correlationId,
        payload: { paymentId: row.payment_id, orderId: row.order_id, buyerId: row.buyer_id, artworkId: row.artwork_id, amount: Number(row.amount), currency: row.currency },
      });
    }
    return { orderIds, reservationIds };
  }, existingClient);
}

/**
 * Idempotency gate for the Stripe webhook (Phase 6, G-04): the caller must
 * check this returns `true` (a genuinely new event) before acting on it.
 * `on conflict (provider_event_id) do nothing` means a duplicate delivery —
 * Stripe retries on any non-2xx response, and can also just double-send —
 * returns `false` without a second row, so the caller's side effects never
 * run twice for the same event id.
 */
/** Open checkout sessions created more than `olderThanMinutes` ago: abandoned or never reported by Stripe. */
export async function findStaleOpenCheckoutSessions(olderThanMinutes: number): Promise<{ stripeSessionId: string; orderIds: string[] }[]> {
  const rows = await query<{ stripe_session_id: string; order_ids: string[] }>(
    `select stripe_session_id, order_ids from commerce.checkout_sessions
     where status = 'open' and created_at < now() - make_interval(mins => $1::int) order by created_at`,
    [olderThanMinutes],
  );
  return rows.map((row) => ({ stripeSessionId: row.stripe_session_id, orderIds: row.order_ids }));
}

export async function recordPaymentEvent(providerEventId: string, eventType: string, payload: unknown, client?: PoolClient): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `insert into commerce.payment_events (provider_event_id, event_type, payload) values ($1, $2, $3::jsonb)
     on conflict (provider_event_id) do nothing returning id`,
    [providerEventId, eventType, JSON.stringify(payload)], client,
  );
  return rows.length > 0;
}

/**
 * Driven by Stripe's `payment_intent.payment_failed` webhook. Only acts on
 * a still-`open` checkout session — if the session is already `completed`
 * (e.g. a retried payment on the same PaymentIntent eventually succeeded)
 * or already `expired` (a previous failure event already handled it), this
 * is a safe no-op. Returns the reservation ids the caller must release
 * remotely (Artist & Artwork's reservation API is out-of-schema for
 * Commerce, so that HTTP call happens at the call site, same pattern as
 * the checkout handler's own reservation calls).
 */
export async function handlePaymentFailed(orderIds: string[], correlationId: string, existingClient?: PoolClient): Promise<{ reservationIds: string[] } | null> {
  if (orderIds.length === 0) return null;
  return transaction(async (client) => {
    const session = await client.query<{ stripe_session_id: string; reservation_ids: string[]; order_ids: string[] }>(
      `select stripe_session_id, reservation_ids, order_ids from commerce.checkout_sessions where order_ids ?| $1::text[] and status = 'open' for update`,
      [orderIds],
    );
    if (!session.rows[0]) return null;
    const { stripe_session_id: stripeSessionId, reservation_ids: reservationIds, order_ids: sessionOrderIds } = session.rows[0];
    await client.query(`update commerce.checkout_sessions set status = 'expired' where stripe_session_id = $1`, [stripeSessionId]);
    await client.query(`update commerce.orders set status = 'cancelled', updated_at = now() where id = any($1::uuid[])`, [sessionOrderIds]);
    const failed = await client.query<{ payment_id: string; order_id: string; amount: string; currency: string; buyer_id: string; artwork_id: string }>(
      `update commerce.payments p set status = 'failed', updated_at = now()
       from commerce.orders o
       where p.order_id = any($1::uuid[]) and o.id = p.order_id
       returning p.id as payment_id, p.order_id, p.amount::text, o.currency, o.buyer_id::text, o.artwork_id::text`,
      [sessionOrderIds],
    );
    for (const row of failed.rows) {
      await writeOutboxEvent(client, SCHEMA, {
        type: "PaymentFailed",
        aggregateId: row.order_id,
        correlationId,
        payload: { paymentId: row.payment_id, orderId: row.order_id, buyerId: row.buyer_id, artworkId: row.artwork_id, amount: Number(row.amount), currency: row.currency },
      });
    }
    return { reservationIds };
  }, existingClient);
}

/**
 * Driven by Stripe's `charge.refunded` webhook. Only records the refund on
 * the payment row — the plan's event catalog (§7.3) doesn't list a refund
 * event type, so this deliberately doesn't invent one; "handle" here means
 * durably recording the state transition, not publishing something nothing
 * consumes yet.
 */
export async function handleChargeRefunded(orderIds: string[], client?: PoolClient): Promise<void> {
  if (orderIds.length === 0) return;
  await query(`update commerce.payments set status = 'refunded', updated_at = now() where order_id = any($1::uuid[])`, [orderIds], client);
}
