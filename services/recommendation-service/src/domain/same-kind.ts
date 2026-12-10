import { styleGroupOf, type Artwork, type StyleGroup } from "@atelier/contracts";
import { similarity, type Embeddings } from "./similarity.ts";

/**
 * Hand-picked, not tuned against any data. How a work is made says most about "the same kind of work", then its art
 * movement, then what it shows; looking alike counts as much as one shared artwork type and movement together.
 */
export const SAME_KIND_WEIGHTS = { technique: 2, movement: 1.5, subject: 1, visual: 3 } as const satisfies Record<StyleGroup | "visual", number>;

type Candidate = Pick<Artwork, "id" | "style" | "availability" | "verificationStatus">;

function tagsByGroup(styles: readonly string[]): Record<StyleGroup, Set<string>> {
  const groups: Record<StyleGroup, Set<string>> = { technique: new Set(), subject: new Set(), movement: new Set() };
  for (const style of styles) if (style.trim()) groups[styleGroupOf(style)].add(style.trim().toLowerCase());
  return groups;
}

/** Weighted count of the styles `other` shares with `own`, group by group. */
function sharedStyles(own: Record<StyleGroup, Set<string>>, other: readonly string[]): number {
  let score = 0;
  for (const style of new Set(other.map((tag) => tag.trim().toLowerCase()))) {
    for (const group of ["technique", "movement", "subject"] as const) {
      if (own[group].has(style)) score += SAME_KIND_WEIGHTS[group];
    }
  }
  return score;
}

/**
 * Works of the same kind as `target`, best first: available and verified works that share at least one of its styles
 * (artwork type, movement or subject), ranked by the styles they share plus how much they look like it. The look is
 * the cosine of the two CLIP vectors, rescaled to 0..1 across the candidates, and 0 for works without a vector, so the
 * ranking still works on styles alone. A target with no styles at all is matched on looks alone.
 */
export function rankSameKind<T extends Candidate>(target: Candidate, artworks: readonly T[], embeddings: Embeddings | undefined, limit: number): T[] {
  const own = tagsByGroup(target.style);
  const hasStyles = own.technique.size + own.movement.size + own.subject.size > 0;
  const vector = embeddings?.get(target.id);
  const candidates = artworks.filter((artwork) => artwork.id !== target.id && artwork.availability === "available" && artwork.verificationStatus === "verified");

  const looks = new Map<string, number>();
  if (vector) {
    for (const artwork of candidates) {
      const other = embeddings!.get(artwork.id);
      if (other) looks.set(artwork.id, similarity(vector, other));
    }
  }
  const values = [...looks.values()];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const look = (id: string) => (looks.has(id) && high > low ? (looks.get(id)! - low) / (high - low) : 0);

  return candidates
    .map((artwork) => ({ artwork, shared: sharedStyles(own, artwork.style) }))
    .filter((entry) => (hasStyles ? entry.shared > 0 : looks.has(entry.artwork.id)))
    .map((entry) => ({ ...entry, score: entry.shared + SAME_KIND_WEIGHTS.visual * look(entry.artwork.id) }))
    .sort((a, b) => b.score - a.score || a.artwork.id.localeCompare(b.artwork.id))
    .slice(0, limit)
    .map((entry) => entry.artwork);
}
