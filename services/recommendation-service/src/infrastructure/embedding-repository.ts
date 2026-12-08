import { query } from "@atelier/persistence";

const CACHE_MS = 5 * 60 * 1000;
let cache: { at: number; vectors: Map<string, Float32Array> } | null = null;

/** All stored vectors, held in memory as typed arrays: parsing thousands of them on every request is too slow. */
export async function loadEmbeddings(): Promise<Map<string, Float32Array>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.vectors;
  const rows = await query<{ artwork_id: string; embedding: number[] }>(
    `select artwork_id::text, embedding from recommendation.artwork_embeddings`, [],
  );
  cache = { at: Date.now(), vectors: new Map(rows.map((row) => [row.artwork_id, Float32Array.from(row.embedding)])) };
  return cache.vectors;
}

export async function listEmbeddedImages(): Promise<Map<string, string>> {
  const rows = await query<{ artwork_id: string; image_url: string }>(
    `select artwork_id::text, image_url from recommendation.artwork_embeddings`, [],
  );
  return new Map(rows.map((row) => [row.artwork_id, row.image_url]));
}

export async function saveEmbedding(input: { artworkId: string; imageUrl: string; model: string; embedding: number[] }): Promise<void> {
  await query(
    `insert into recommendation.artwork_embeddings (artwork_id, image_url, model, embedding)
     values ($1::uuid, $2, $3, $4::real[])
     on conflict (artwork_id) do update set image_url = excluded.image_url, model = excluded.model, embedding = excluded.embedding, updated_at = now()`,
    [input.artworkId, input.imageUrl, input.model, input.embedding],
  );
  cache = null;
}
