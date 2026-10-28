import { query } from "@atelier/persistence";
import type { PublishedExhibitionRef } from "../application/explore.ts";

export async function findPublishedExhibitionsFor(ids: string[]): Promise<PublishedExhibitionRef[]> {
  const rows = await query<{ artwork_id: string; slug: string; title: string; updated_at_ms: number }>(
    `select distinct p.artwork_id::text, e.slug, e.title, (extract(epoch from e.updated_at) * 1000)::float8 as updated_at_ms
       from room_preview.exhibition_placements p
       join room_preview.exhibitions e on e.id = p.exhibition_id and e.status = 'published' and e.exhibition_type <> 'private'
      where p.artwork_id = any($1::uuid[])`,
    [ids],
  );
  return rows.map((r) => ({ artworkId: r.artwork_id, slug: r.slug, title: r.title, updatedAtMs: r.updated_at_ms }));
}

export async function findFeaturedArtworkIds(): Promise<string[]> {
  const rows = await query<{ artwork_id: string }>(
    `select distinct p.artwork_id::text
       from room_preview.exhibition_placements p
       join room_preview.exhibitions e on e.id = p.exhibition_id and e.status = 'published' and e.exhibition_type <> 'private'`,
  );
  return rows.map((r) => r.artwork_id);
}
