import { query, transaction } from "@atelier/persistence";

export async function reconcileCheckoutInventory(sessionId: string, dependencies: {
  commit: (reservationId: string) => Promise<boolean>;
  release: (reservationId: string) => Promise<void>;
}): Promise<boolean> {
  return transaction(async (client) => {
    const rows = await client.query<{ status: string; reservation_ids: string[]; inventory_synced_at: string | null }>(
      `select status, reservation_ids, inventory_synced_at from commerce.checkout_sessions where stripe_session_id=$1 for update`, [sessionId],
    );
    const session = rows.rows[0];
    if (!session || session.status === "open") return false;
    if (session.inventory_synced_at) return true;
    const results = await Promise.allSettled(session.reservation_ids.map(async (id) => {
      if (session.status === "completed") {
        if (!await dependencies.commit(id)) throw new Error("Reservation cannot be committed");
      } else await dependencies.release(id);
    }));
    const failed = results.some(result => result.status === "rejected");
    await client.query(`update commerce.checkout_sessions set inventory_attempts=inventory_attempts+1,
      inventory_synced_at=case when $2 then null else now() end,
      inventory_error=case when $2 then 'Inventory requires reconciliation' else null end where stripe_session_id=$1`, [sessionId, failed]);
    return !failed;
  });
}

export async function findInventoryReconciliationSessions(): Promise<string[]> {
  const rows = await query<{ stripe_session_id: string }>(`select stripe_session_id from commerce.checkout_sessions
    where status <> 'open' and inventory_synced_at is null and inventory_attempts < 10 order by created_at limit 20`);
  return rows.map(row => row.stripe_session_id);
}
