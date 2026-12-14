import type { Artwork } from "@atelier/contracts";
import { query, transaction, type PoolClient } from "@atelier/persistence";
import { cachedLoader } from "./read-model-cache.ts";

// Every catalog page used to re-read and re-parse all ~4,900 rows. Reads now share one load for a few seconds; every write below
// drops it, and the short TTL covers a write another instance made. Callers must not mutate the returned list.
const readModel = cachedLoader(async () => {
  const rows = await query<{ payload: Artwork }>(`select payload from catalog_discovery.artwork_read_models order by (payload->>'title'), (payload->>'id')`);
  return rows.map((row) => row.payload);
}, 5_000);

export function listReadModel(): Promise<Artwork[]> {
  return readModel.get();
}

const browseArtworkOrder = cachedLoader(async () => {
  const rows = await query<{ id: string }>(`select artwork_id::text as id from catalog_discovery.browse_artwork_order order by position`);
  return rows.map((row) => row.id);
}, 5_000);

export function listBrowseArtworkOrder(): Promise<string[]> {
  return browseArtworkOrder.get();
}

/**
 * Idempotent full replace: upserts every artwork from the current source
 * snapshot and removes read-model rows no longer present upstream. Safe to
 * call repeatedly (e.g. on a poll interval) — this is the backfill path
 * MICROSERVICE_100_PLAN.md Phase 2 calls for, ahead of Phase 4 wiring it to
 * events instead of a poll.
 */
export async function syncReadModel(artworks: Artwork[], existingClient?: PoolClient): Promise<void> {
  await transaction(async (client) => {
    const ids = artworks.map((artwork) => artwork.id);
    for (const artwork of artworks) {
      await client.query(
        `insert into catalog_discovery.artwork_read_models (id, payload, synced_at)
         values ($1::uuid, $2::jsonb, now())
         on conflict (id) do update set payload = excluded.payload, synced_at = now()`,
        [artwork.id, JSON.stringify(artwork)],
      );
    }
    if (ids.length > 0) {
      await client.query(`delete from catalog_discovery.artwork_read_models where not (id = any($1::uuid[]))`, [ids]);
    } else {
      await client.query(`delete from catalog_discovery.artwork_read_models`);
    }
  }, existingClient);
  readModel.invalidate();
}

/**
 * Single-row upsert used by the event consumer — the fast path that keeps
 * the read model fresh within one publish/consume round trip instead of
 * waiting for the next poll tick. Callers must only pass artworks that
 * belong in the public read model (see removeReadModelArtwork otherwise).
 */
export async function upsertReadModelArtwork(artwork: Artwork, client?: PoolClient): Promise<void> {
  await query(
    `insert into catalog_discovery.artwork_read_models (id, payload, synced_at)
     values ($1::uuid, $2::jsonb, now())
     on conflict (id) do update set payload = excluded.payload, synced_at = now()`,
    [artwork.id, JSON.stringify(artwork)],
    client,
  );
  readModel.invalidate();
}

/**
 * The event fast path's counterpart to an upsert: an artwork.verified event
 * with status "rejected", or any event fetch that now shows a non-verified
 * artwork (e.g. an artist edit reset it back to pending), means the read
 * model must drop the row rather than upsert a pending/rejected snapshot
 * into what is supposed to be a verified-only public projection.
 */
export async function removeReadModelArtwork(artworkId: string, client?: PoolClient): Promise<void> {
  await query(`delete from catalog_discovery.artwork_read_models where id::text = $1`, [artworkId], client);
  readModel.invalidate();
}

/** Update denormalized names using the canonical profile fetched under the refresh lock. */
export async function updateReadModelArtist(artistId: string, displayName: string, client: PoolClient): Promise<void> {
  await query(
    `update catalog_discovery.artwork_read_models
     set payload = jsonb_set(payload, '{artist}', to_jsonb($2::text), true), synced_at = now()
     where payload->>'artistId' = $1`,
    [artistId, displayName], client,
  );
  readModel.invalidate();
}
