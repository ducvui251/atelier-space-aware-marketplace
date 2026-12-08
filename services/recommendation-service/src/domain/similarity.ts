/** Vectors are unit length (the AI service normalises them), so the dot product is the cosine similarity. */
export type Embeddings = ReadonlyMap<string, Float32Array>;

export function similarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i]! * b[i]!;
  return sum;
}

/** Ids of the artworks that look most like `artworkId`, best first; empty when it has no vector yet. */
export function mostSimilar(embeddings: Embeddings, artworkId: string, limit: number): string[] {
  const target = embeddings.get(artworkId);
  if (!target) return [];
  return [...embeddings]
    .filter(([id]) => id !== artworkId)
    .map(([id, vector]) => ({ id, score: similarity(target, vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.id);
}

/**
 * How much each artwork looks like the closest saved one, rescaled to 0..1 across the catalogue: raw CLIP scores sit
 * in a narrow band, so only their order and spread within this set mean anything. Empty when no saved work has a vector.
 */
export function visualAffinity(embeddings: Embeddings, savedIds: ReadonlySet<string>): Map<string, number> {
  const saved = [...savedIds].map((id) => embeddings.get(id)).filter((vector) => vector !== undefined);
  const raw = new Map<string, number>();
  if (saved.length === 0) return raw;
  let low = Infinity;
  let high = -Infinity;
  for (const [id, vector] of embeddings) {
    if (savedIds.has(id)) continue;
    const best = Math.max(...saved.map((other) => similarity(vector, other)));
    raw.set(id, best);
    low = Math.min(low, best);
    high = Math.max(high, best);
  }
  for (const [id, value] of raw) raw.set(id, high > low ? (value - low) / (high - low) : 0);
  return raw;
}
