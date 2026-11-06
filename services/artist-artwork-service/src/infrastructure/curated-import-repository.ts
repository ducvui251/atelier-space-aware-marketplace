import type { FitzArtworkImportRequest } from "@atelier/contracts";
import { query, transaction } from "@atelier/persistence";
import { writeOutboxEvent } from "@atelier/events";
import { findPersistedArtwork, listPersistedArtworksByIds } from "./catalog-repository.ts";

export async function listImportedArtworks(sources: readonly string[] = ["fitzwilliam"]) {
  const rows = await query<{ id: string; source_key: string }>(
    "select id::text, source_key from artist_artwork.artworks where source_key like any($1::text[]) and verification_status='verified' order by source_key",
    [sources.map(source => `${source}:%`)],
  );
  // One query for all of them (was one query per row); includeAllStatuses keeps the same no-filter behaviour as findPersistedArtwork.
  const byId = new Map((await listPersistedArtworksByIds(rows.map((row) => row.id), { includeAllStatuses: true })).map((artwork) => [artwork.id, artwork]));
  return rows.map((row) => ({ sourceKey: row.source_key, artwork: byId.get(row.id) ?? null }));
}

/** Source keys deduplicate retries; import updates never reset inventory or review state. */
export async function importCuratedArtwork(input: FitzArtworkImportRequest, correlationId: string) {
  const { id, action } = await transaction(async (client) => {
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [input.sourceKey]);
    const artist = await client.query<{ id: string }>(
      `insert into artist_artwork.artist_profiles (source_key, display_name, bio, nationality, image_url, verification_status)
       values ($1, $2, $3, $4, $5, 'verified')
       on conflict (source_key) do update set display_name=excluded.display_name, bio=excluded.bio,
         nationality=excluded.nationality, image_url=excluded.image_url
       returning id::text`,
      [input.artist.sourceKey, input.artist.displayName, input.artist.bio, input.artist.nationality, input.artist.imageUrl],
    );
    const artistId = artist.rows[0].id;
    const existing = await client.query<{ id: string }>("select id::text from artist_artwork.artworks where source_key=$1 for update", [input.sourceKey]);
    const image = existing.rows[0] ? await client.query<{ image_url: string }>(
      "select image_url from artist_artwork.artwork_images where artwork_id=$1 and is_primary=true", [existing.rows[0].id],
    ) : null;
    const written = await client.query<{ id: string }>(
      `insert into artist_artwork.artworks as a
         (source_key, artist_id, title, description, medium, width_cm, height_cm, creation_year, price, currency,
          edition_type, orientation, dominant_colors, styles, shipping_method, flat_rate_amount, verification_status)
       values ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, 'flat_rate', $15, 'verified')
       on conflict (source_key) do update set artist_id=excluded.artist_id, title=excluded.title,
         description=excluded.description, medium=excluded.medium, width_cm=excluded.width_cm, height_cm=excluded.height_cm,
         creation_year=excluded.creation_year, price=excluded.price, currency=excluded.currency,
         edition_type=excluded.edition_type, orientation=excluded.orientation, dominant_colors=excluded.dominant_colors,
         styles=excluded.styles, shipping_method=excluded.shipping_method, flat_rate_amount=excluded.flat_rate_amount
       where (a.artist_id, a.title, a.description, a.medium, a.width_cm, a.height_cm, a.creation_year, a.price, a.currency,
              a.edition_type, a.orientation, a.dominant_colors, a.styles, a.shipping_method, a.flat_rate_amount)
         is distinct from (excluded.artist_id, excluded.title, excluded.description, excluded.medium, excluded.width_cm,
              excluded.height_cm, excluded.creation_year, excluded.price, excluded.currency, excluded.edition_type,
              excluded.orientation, excluded.dominant_colors, excluded.styles, excluded.shipping_method, excluded.flat_rate_amount)
       returning id::text`,
      [input.sourceKey, artistId, input.title, input.description, input.medium, input.widthCm, input.heightCm,
        input.year || null, input.price, input.currency, input.editionType, input.orientation,
        JSON.stringify(input.dominantColors), JSON.stringify(input.style), input.flatRateAmount],
    );
    const id = written.rows[0]?.id ?? existing.rows[0].id;
    const imageChanged = image?.rows[0]?.image_url !== input.imageUrl;
    if (!image?.rows.length) {
      await client.query("insert into artist_artwork.artwork_images (artwork_id, image_url, is_primary) values ($1, $2, true)", [id, input.imageUrl]);
    } else if (imageChanged) {
      await client.query("update artist_artwork.artwork_images set image_url=$2 where artwork_id=$1 and is_primary=true", [id, input.imageUrl]);
    }
    // shortcut: artist-only corrections reach discovery on its next reconciliation; add artist events if immediate refresh is needed.
    const action = !existing.rows.length ? "created" : written.rows.length || imageChanged ? "updated" : "unchanged";
    if (action !== "unchanged") {
      await writeOutboxEvent(client, "artist_artwork", {
        type: "ArtworkPublished", aggregateId: id, correlationId,
        payload: { artworkId: id, artistId, title: input.title, artistName: input.artist.displayName },
      });
    }
    return { id, action };
  });
  const artwork = await findPersistedArtwork(id);
  if (!artwork) throw new Error("Imported artwork was not persisted");
  return { artwork, action };
}
