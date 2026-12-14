import { z } from "zod";

// How a room should feel. Unlike styles (how a work is made or what it shows), a mood is not typed in by the artist:
// the recommendation service reads it off each picture's CLIP vector (see services/recommendation-service/src/domain/moods.ts).

export const MOODS = [
  { slug: "calm", label: "Calm", description: "Soft, quiet pieces for rest" },
  { slug: "warm", label: "Warm", description: "Earthy tones for gathering" },
  { slug: "energetic", label: "Energetic", description: "Bold colour, lively movement" },
  { slug: "dramatic", label: "Dramatic", description: "Deep contrast, statement walls" },
  { slug: "nostalgic", label: "Nostalgic", description: "Stories from another time" },
  { slug: "dreamy", label: "Dreamy", description: "Light, poetic, imaginative" },
] as const;

export type MoodSlug = (typeof MOODS)[number]["slug"];
export const MOOD_SLUGS = MOODS.map((mood) => mood.slug) as [MoodSlug, ...MoodSlug[]];
export const MoodSlugSchema = z.enum(MOOD_SLUGS);

export function moodLabel(slug: string): string | undefined {
  return MOODS.find((mood) => mood.slug === slug)?.label;
}

/** Home "Browse by mood": how many works each mood has for sale and one of them to show on the tile. */
export const MoodSummaryResponseSchema = z.object({
  items: z.array(z.object({ mood: MoodSlugSchema, count: z.number().int().nonnegative(), coverArtworkId: z.string().nullable() })),
});
export type MoodSummary = z.infer<typeof MoodSummaryResponseSchema>;

/** Every work whose main or second mood is `mood`, closest match first (catalogue search filters and orders by it). */
export const MoodArtworksQuerySchema = z.object({ mood: MoodSlugSchema });
export const MoodArtworksResponseSchema = z.object({ artworkIds: z.array(z.string()) });

/**
 * What a visitor did, kept in their browser and sent with the "Picked for you" request. Points per action:
 * picking a mood 1, opening a work 2, saving it 4, adding it to the cart 6.
 */
export const TASTE_POINTS = { mood: 1, view: 2, save: 4, cart: 6 } as const;
export const TasteSignalSchema = z.union([
  z.object({ kind: z.literal("mood"), mood: MoodSlugSchema }),
  z.object({ kind: z.enum(["view", "save", "cart"]), artworkId: z.string().min(1).max(64) }),
]);
export type TasteSignal = z.infer<typeof TasteSignalSchema>;

export const PickedForYouRequestSchema = z.object({
  buyerId: z.string().uuid().optional(),
  signals: z.array(TasteSignalSchema).max(100),
  limit: z.number().int().min(1).max(12).default(8),
});

export const PickedForYouResponseSchema = z.object({
  items: z.array(z.object({ artworkId: z.string(), fresh: z.boolean() })),
  /** The mood most of the picks follow, and the strongest thing the visitor did towards it; null when there is nothing to go on. */
  basis: z.object({ mood: MoodSlugSchema, kind: z.enum(["mood", "view", "save", "cart"]) }).nullable(),
});
export type PickedForYou = z.infer<typeof PickedForYouResponseSchema>;
