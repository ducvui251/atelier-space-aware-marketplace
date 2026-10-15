import type { Artist } from "@atelier/contracts";
import { ArtistProfileUpdatedPayloadSchema } from "@atelier/contracts/events";
import { requestInternalService } from "@atelier/config/service-client";
import type { PoolClient } from "@atelier/persistence";
import { lockArtworkRefresh } from "./reconciliation.ts";
import { updateReadModelArtist } from "./read-model-repository.ts";

async function sourceArtist(id: string, correlationId?: string): Promise<Artist> {
  return requestInternalService<Artist>("artist-artwork", `/v1/artist-artwork/artists/${encodeURIComponent(id)}`, { correlationId });
}

export async function refreshArtistProfile(payload: unknown, client: PoolClient, correlationId?: string, source = sourceArtist): Promise<void> {
  const parsed = ArtistProfileUpdatedPayloadSchema.safeParse(payload);
  if (!parsed.success) return;
  await lockArtworkRefresh(client);
  // Canonical reads under the shared lock keep old deliveries and snapshots from restoring old names.
  const artist = await source(parsed.data.artistId, correlationId);
  await updateReadModelArtist(artist.id, artist.displayName, client);
}
