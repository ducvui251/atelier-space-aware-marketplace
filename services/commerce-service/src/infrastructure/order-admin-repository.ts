import { query, transaction, type PoolClient } from "@atelier/persistence";
import { writeOutboxEvent } from "@atelier/events";
import { checkAdminOrderAction, type AdminOrderAction, type OrderFacts, type Refusal } from "../domain/admin-order-rules.ts";
import { CHECKOUT_WINDOW_MINUTES } from "./order-repository.ts";

const SCHEMA = "commerce";

export type AdminOrderResult = { ok: true } | { error: "NOT_FOUND" } | { error: Refusal };

/** Locks the order and reads the facts the rules decide on (status, age, whether a payment succeeded or was refunded). */
async function lockFacts(client: PoolClient, id: string): Promise<OrderFacts | null> {
  const rows = await query<{ status: OrderFacts["status"]; age_minutes: string; paid: boolean; open_checkout: boolean }>(
    `select o.status, (extract(epoch from (now() - o.created_at)) / 60)::text as age_minutes,
            exists (select 1 from commerce.payments p where p.order_id = o.id and p.status in ('success', 'refunded')) as paid,
            exists (select 1 from commerce.checkout_sessions s where s.status = 'open' and s.order_ids ? o.id::text) as open_checkout
     from commerce.orders o where o.id::text = $1 for update of o`,
    [id],
    client,
  );
  return rows[0] ? { status: rows[0].status, ageMinutes: Number(rows[0].age_minutes), paid: rows[0].paid, openCheckout: rows[0].open_checkout } : null;
}

async function guarded(id: string, action: AdminOrderAction, run: (client: PoolClient, facts: OrderFacts) => Promise<void>): Promise<AdminOrderResult> {
  return transaction(async (client) => {
    const facts = await lockFacts(client, id);
    if (!facts) return { error: "NOT_FOUND" as const };
    const refusal = checkAdminOrderAction(facts, action, CHECKOUT_WINDOW_MINUTES);
    if (refusal) return { error: refusal };
    await run(client, facts);
    return { ok: true as const };
  });
}

/** Cancels an unpaid order whose payment window is over; its failed payments are announced like any other failed payment. */
export function cancelOrderAsAdmin(id: string, correlationId: string): Promise<AdminOrderResult> {
  return guarded(id, "cancel", async (client, facts) => {
    if (facts.status === "cancelled") return;
    await query(`update commerce.orders set status = 'cancelled', updated_at = now() where id::text = $1`, [id], client);
    const failed = await query<{ payment_id: string; amount: string; currency: string; buyer_id: string; artwork_id: string }>(
      `update commerce.payments p set status = 'failed', updated_at = now()
       from commerce.orders o
       where p.order_id::text = $1 and o.id = p.order_id and p.status not in ('success', 'refunded', 'failed')
       returning p.id::text as payment_id, p.amount::text, o.currency, o.buyer_id::text, o.artwork_id::text`,
      [id],
      client,
    );
    for (const row of failed) {
      await writeOutboxEvent(client, SCHEMA, {
        type: "PaymentFailed",
        aggregateId: id,
        correlationId,
        payload: { paymentId: row.payment_id, orderId: id, buyerId: row.buyer_id, artworkId: row.artwork_id, amount: Number(row.amount), currency: row.currency },
      });
    }
  });
}

/** Removes an unpaid order for good (its payments, shipment and review rows go with it). */
export function deleteOrderAsAdmin(id: string): Promise<AdminOrderResult> {
  return guarded(id, "delete", async (client) => {
    await query(`delete from commerce.orders where id::text = $1`, [id], client);
  });
}

/** Corrects the shipping address of an order that has not shipped yet; keys not sent keep their value. */
export function updateOrderAddress(id: string, address: Record<string, unknown>): Promise<AdminOrderResult> {
  return guarded(id, "edit-address", async (client) => {
    await query(`update commerce.orders set shipping_address = shipping_address || $2::jsonb, updated_at = now() where id::text = $1`, [id, JSON.stringify(address)], client);
  });
}
