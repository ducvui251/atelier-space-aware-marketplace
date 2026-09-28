import type { Collection } from "@atelier/contracts";
import { query } from "@atelier/persistence";

interface CollectionRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  image_url: string;
  artwork_count: string;
}

function mapCollection(row: CollectionRow): Collection {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    imageUrl: row.image_url,
    artworkCount: Number(row.artwork_count),
  };
}

/**
 * Curated collections with a truthful artwork count derived from
 * collection_items at read time (migration 0011). Owned by Catalog &
 * Discovery; never sourced from Gateway fixtures.
 */
export async function listCollections(): Promise<Collection[]> {
  const rows = await query<CollectionRow>(
    `select c.id::text, c.slug, c.title, c.description, c.image_url,
            count(i.artwork_id)::text as artwork_count
     from catalog_discovery.collections c
     left join catalog_discovery.collection_items i on i.collection_id = c.id
     group by c.id, c.slug, c.title, c.description, c.image_url, c.sort_order
     order by c.sort_order, c.title`,
  );
  return rows.map(mapCollection);
}

export async function findCollectionBySlug(slug: string): Promise<Collection | null> {
  const rows = await query<CollectionRow>(
    `select c.id::text, c.slug, c.title, c.description, c.image_url,
            count(i.artwork_id)::text as artwork_count
     from catalog_discovery.collections c
     left join catalog_discovery.collection_items i on i.collection_id = c.id
     where c.slug = $1
     group by c.id, c.slug, c.title, c.description, c.image_url, c.sort_order`,
    [slug],
  );
  return rows[0] ? mapCollection(rows[0]) : null;
}

/** Curated artwork order for one collection, as set by collection_items.sort_order. */
export async function listCollectionArtworkIds(collectionId: string): Promise<string[]> {
  const rows = await query<{ artwork_id: string }>(
    `select artwork_id::text from catalog_discovery.collection_items where collection_id = $1 order by sort_order`,
    [collectionId],
  );
  return rows.map((row) => row.artwork_id);
}
