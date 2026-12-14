import { MOOD_SLUGS, type MoodSlug } from "@atelier/contracts";
import { MOOD_PROTOTYPES } from "./mood-prototypes.ts";
import { similarity, type Embeddings } from "./similarity.ts";

/** A work's moods: the main one and up to two more that also fit clearly. `scores` follows MOOD_SLUGS. */
export interface MoodTags {
  primary: MoodSlug;
  secondary: MoodSlug[];
  scores: number[];
}

/** How far above the catalogue's average (in standard deviations) a second mood must sit to count. */
export const SECONDARY_MIN_SCORE = 1;
const MAX_SECONDARY = 2;

/**
 * Zero-shot moods from each picture's CLIP vector. Raw CLIP scores favour some descriptions for every picture (almost
 * everything is "nostalgic" raw), so each mood's score is first standardised across the catalogue: a work's mood is the
 * one it fits unusually well compared with the other works, which spreads the catalogue over all six moods.
 */
export function tagMoods(embeddings: Embeddings, prototypes: Record<string, readonly number[]> = MOOD_PROTOTYPES): Map<string, MoodTags> {
  const vectors = MOOD_SLUGS.map((mood) => Float32Array.from(prototypes[mood] ?? []));
  const raw = new Map<string, number[]>();
  for (const [id, vector] of embeddings) raw.set(id, vectors.map((prototype) => similarity(vector, prototype)));
  const tags = new Map<string, MoodTags>();
  if (raw.size === 0) return tags;
  const mean = MOOD_SLUGS.map((_, k) => [...raw.values()].reduce((sum, scores) => sum + scores[k]!, 0) / raw.size);
  const spread = MOOD_SLUGS.map((_, k) => Math.sqrt([...raw.values()].reduce((sum, scores) => sum + (scores[k]! - mean[k]!) ** 2, 0) / raw.size) || 1);
  for (const [id, scores] of raw) {
    const standard = scores.map((score, k) => (score - mean[k]!) / spread[k]!);
    const order = MOOD_SLUGS.map((_, k) => k).sort((a, b) => standard[b]! - standard[a]!);
    tags.set(id, {
      primary: MOOD_SLUGS[order[0]!]!,
      secondary: order.slice(1, 1 + MAX_SECONDARY).filter((k) => standard[k]! >= SECONDARY_MIN_SCORE).map((k) => MOOD_SLUGS[k]!),
      scores: standard,
    });
  }
  return tags;
}

/** Works carrying `mood`: those where it is the main mood first, then those where it is a second one; best fit first in each. */
export function rankByMood(tags: ReadonlyMap<string, MoodTags>, mood: MoodSlug, keep: (id: string) => boolean = () => true): string[] {
  const k = MOOD_SLUGS.indexOf(mood);
  const main: [string, number][] = [];
  const second: [string, number][] = [];
  for (const [id, tag] of tags) {
    if (!keep(id)) continue;
    if (tag.primary === mood) main.push([id, tag.scores[k]!]);
    else if (tag.secondary.includes(mood)) second.push([id, tag.scores[k]!]);
  }
  const byScore = (a: [string, number], b: [string, number]) => b[1] - a[1];
  return [...main.sort(byScore), ...second.sort(byScore)].map(([id]) => id);
}
