import { TASTE_POINTS, type Artwork, type MoodSlug, type PickedForYou, type TasteSignal } from "@atelier/contracts";
import type { MoodTags } from "./moods.ts";

/** Hand-picked shares of the score, not tuned against data yet: adjust once click and purchase rates come in. */
export const PICK_WEIGHTS = { mood: 0.4, style: 0.3, price: 0.2, popularity: 0.1 } as const;
/** Works from a mood the visitor has not shown interest in, mixed in so the list does not repeat one feeling. */
export const FRESH_PICKS = 2;

type Kind = TasteSignal["kind"];
/** When two actions count the same towards a mood, the stronger one is named as the reason. */
const KIND_ORDER: Kind[] = ["cart", "save", "view", "mood"];

export interface PickInput {
  artworks: readonly Artwork[];
  tags: ReadonlyMap<string, MoodTags>;
  signals: readonly TasteSignal[];
  /** 0..1, most viewed lately = 1. */
  popularity: ReadonlyMap<string, number>;
  limit: number;
}

const add = <K>(map: Map<K, number>, key: K, value: number) => map.set(key, (map.get(key) ?? 0) + value);
const scaled = <K>(map: Map<K, number>) => {
  const top = Math.max(0, ...map.values());
  return new Map([...map].map(([key, value]) => [key, top > 0 ? value / top : 0]));
};

/**
 * "Picked for you": each action adds its points to the mood(s), styles and price of what it touched, then every work
 * for sale is scored by how well it matches those (mood 40%, style 30%, price 20%, popularity 10%). Works the visitor
 * already touched are left out (they have seen, saved or carted them). Nothing to go on → no picks.
 */
export function pickForYou(input: PickInput): PickedForYou {
  const byId = new Map(input.artworks.map((artwork) => [artwork.id, artwork]));
  const moods = new Map<MoodSlug, number>();
  const styles = new Map<string, number>();
  const reasons = new Map<string, number>(); // `${mood} ${kind}` → points
  const prices: { log: number; weight: number }[] = [];
  const touched = new Set<string>();

  for (const signal of input.signals) {
    const points = TASTE_POINTS[signal.kind];
    if (signal.kind === "mood") {
      add(moods, signal.mood, points);
      add(reasons, `${signal.mood} mood`, points);
      continue;
    }
    touched.add(signal.artworkId);
    const artwork = byId.get(signal.artworkId);
    if (!artwork) continue;
    const tag = input.tags.get(artwork.id);
    if (tag) {
      add(moods, tag.primary, points);
      add(reasons, `${tag.primary} ${signal.kind}`, points);
      for (const mood of tag.secondary) add(moods, mood, points / 2);
    }
    for (const style of artwork.style) add(styles, style, points);
    if (artwork.price > 0) prices.push({ log: Math.log(artwork.price), weight: points });
  }
  if (moods.size === 0 && styles.size === 0) return { items: [], basis: null };

  const moodFit = scaled(moods);
  const styleFit = scaled(styles);
  const priceWeight = prices.reduce((sum, price) => sum + price.weight, 0);
  const usualPrice = priceWeight > 0 ? prices.reduce((sum, price) => sum + price.log * price.weight, 0) / priceWeight : undefined;

  const parts = (artwork: Artwork) => {
    const tag = input.tags.get(artwork.id);
    const mood = tag ? Math.max(moodFit.get(tag.primary) ?? 0, ...tag.secondary.map((other) => (moodFit.get(other) ?? 0) / 2)) : 0;
    const style = Math.max(0, ...artwork.style.map((value) => styleFit.get(value) ?? 0));
    // 1 at the visitor's usual price, 0.5 at double or half of it.
    const price = usualPrice !== undefined && artwork.price > 0 ? 2 ** -Math.abs((Math.log(artwork.price) - usualPrice) / Math.LN2) : 0;
    return { mood, style, price, popularity: input.popularity.get(artwork.id) ?? 0 };
  };

  const candidates = input.artworks
    .filter((artwork) => artwork.availability === "available" && artwork.verificationStatus === "verified" && !touched.has(artwork.id))
    .map((artwork) => ({ artwork, ...parts(artwork) }));
  const score = (c: ReturnType<typeof parts>) => PICK_WEIGHTS.mood * c.mood + PICK_WEIGHTS.style * c.style + PICK_WEIGHTS.price * c.price + PICK_WEIGHTS.popularity * c.popularity;
  type Candidate = (typeof candidates)[number];
  const byBest = (rank: (c: Candidate) => number) => (a: Candidate, b: Candidate) => rank(b) - rank(a) || a.artwork.id.localeCompare(b.artwork.id);

  const freshCount = input.limit >= 4 ? FRESH_PICKS : 0;
  const main = candidates.filter((c) => c.mood > 0 || c.style > 0).sort(byBest(score)).slice(0, input.limit - freshCount);
  const chosen = new Set(main.map((c) => c.artwork.id));
  // A change of pace: the best works from moods the visitor has not touched, matched on style, price and popularity only.
  const fresh = candidates
    .filter((c) => !chosen.has(c.artwork.id) && !moods.has(input.tags.get(c.artwork.id)?.primary as MoodSlug) && input.tags.has(c.artwork.id))
    .sort(byBest((c) => PICK_WEIGHTS.style * c.style + PICK_WEIGHTS.price * c.price + PICK_WEIGHTS.popularity * c.popularity))
    .slice(0, freshCount);

  // Fresh works go third and sixth, so the first row still reads as "more of what you like".
  const items: PickedForYou["items"] = main.map((c) => ({ artworkId: c.artwork.id, fresh: false }));
  fresh.forEach((c, index) => items.splice(Math.min(items.length, 2 + index * 3), 0, { artworkId: c.artwork.id, fresh: true }));

  const topMood = [...moods].sort((a, b) => b[1] - a[1])[0]?.[0];
  const kind = topMood ? KIND_ORDER.map((k) => [k, reasons.get(`${topMood} ${k}`) ?? 0] as const).sort((a, b) => b[1] - a[1])[0]![0] : undefined;
  return { items, basis: topMood && kind ? { mood: topMood, kind } : null };
}
