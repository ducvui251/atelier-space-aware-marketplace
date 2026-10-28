import { z } from "zod";

export const EXPLORE_MAX_IDS = 100;

/** `?artworkIds=a,b,c` — de-duplicated, 1–100 uuids. */
export const ExploreQuerySchema = z.object({
  artworkIds: z.string().min(1)
    .transform((v) => [...new Set(v.split(",").filter(Boolean))])
    .pipe(z.array(z.string().uuid()).min(1).max(EXPLORE_MAX_IDS)),
});

export const ExploreStatusSchema = z.object({
  artworkId: z.string().uuid(),
  exhibition: z.object({ slug: z.string(), title: z.string() }).nullable(),
  exhibitions: z.array(z.object({ slug: z.string(), title: z.string(), thumbnailUrl: z.string().optional() })).optional(),
});
export type ExploreStatus = z.infer<typeof ExploreStatusSchema>;

export const ExploreFeaturedResponseSchema = z.object({ artworkIds: z.array(z.string().uuid()) });
export type ExploreFeaturedResponse = z.infer<typeof ExploreFeaturedResponseSchema>;
