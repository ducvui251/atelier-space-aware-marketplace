import { ArtworkCreateObjectSchema, isAiLabelled, type Artwork } from "@atelier/contracts";
import { z } from "zod";
import { getPool, query, type PoolClient } from "@atelier/persistence";
import { syncReadModel } from "./read-model-repository.ts";

// Shared by full snapshots and event refreshes so an older snapshot cannot win.
export const RECONCILIATION_LOCK = [1729, 1] as const;

const sourceSnapshotSchema = z.object({ items: z.array(ArtworkCreateObjectSchema.extend({
  id: z.string().uuid(), artist: z.string(), createdAt: z.string(), updatedAt: z.string(),
  availability: z.enum(["available", "reserved", "sold"]),
  verificationStatus: z.enum(["pending", "verified", "rejected"]),
  aiDetectionStatus: z.enum(["none", "clean", "detected", "prompt_mismatch", "disputed", "confirmed_ai", "cleared"]).optional(),
}).passthrough()) });

/** Verified, and not on the AI side: AI-labelled works are display-only and never enter the shop's read model. */
export function parseSourceSnapshot(body: unknown): Artwork[] {
  return sourceSnapshotSchema.parse(body).items.filter((artwork) => artwork.verificationStatus === "verified" && !isAiLabelled(artwork)) as Artwork[];
}

/** AI display works use a separate source and never enter the shop read model. */
export function parseAiSnapshot(body: unknown): Artwork[] {
  return sourceSnapshotSchema.parse(body).items.filter((artwork) => artwork.verificationStatus === "verified" && artwork.aiDetectionStatus !== "prompt_mismatch" && isAiLabelled(artwork)) as Artwork[];
}

export async function lockArtworkRefresh(client: PoolClient): Promise<void> {
  await client.query("select pg_advisory_xact_lock($1, $2)", [...RECONCILIATION_LOCK]);
}

export async function lastSuccessfulSync(client?: PoolClient): Promise<number> {
  const rows = await query<{ last_success_at: Date }>("select last_success_at from catalog_discovery.reconciliation_state where id = 1", [], client);
  return rows[0]?.last_success_at?.getTime() ?? 0;
}

/** A skipped follower never fetches; the borrowed connection owns every write. */
export function createReconciler(source: () => Promise<Artwork[]>, connect: () => Promise<PoolClient> = () => getPool().connect(), intervalMs = 60_000) {
  let running = false;
  return async (): Promise<boolean> => {
    if (running) return false;
    running = true;
    let client: PoolClient | undefined;
    let locked = false;
    let destroy = false;
    const onError = () => { destroy = true; };
    try {
      client = await connect();
      client.on("error", onError);
      const result = await client.query<{ acquired: boolean }>("select pg_try_advisory_lock($1, $2) as acquired", [...RECONCILIATION_LOCK]);
      locked = result.rows[0]?.acquired === true;
      if (!locked) return false;
      const freshness = await client.query<{ recent: boolean }>("select last_success_at > clock_timestamp() - ($1::double precision * interval '1 millisecond') as recent from catalog_discovery.reconciliation_state where id = 1", [intervalMs]);
      if (freshness.rows[0]?.recent) return false;
      const artworks = await source();
      if (destroy) throw new Error("Reconciliation connection lost");
      await client.query("BEGIN");
      try {
        await syncReadModel(artworks, client);
        await client.query("insert into catalog_discovery.reconciliation_state (id, last_success_at) values (1, clock_timestamp()) on conflict (id) do update set last_success_at = excluded.last_success_at");
        await client.query("COMMIT");
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { destroy = true; }
        throw error;
      }
      return true;
    } finally {
      if (client) {
        if (locked && !destroy) {
          try {
            const result = await client.query<{ unlocked: boolean }>("select pg_advisory_unlock($1, $2) as unlocked", [...RECONCILIATION_LOCK]);
            destroy = result.rows[0]?.unlocked !== true;
          } catch { destroy = true; }
        }
        client.release(destroy);
        client.removeListener("error", onError);
      }
      running = false;
    }
  };
}
