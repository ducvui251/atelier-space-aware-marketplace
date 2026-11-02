"use client";

import type { Artwork } from "@/types";
import { useApiResource } from "@/lib/client/hooks";
import { ArtworkGrid, ArtworkGridSkeleton } from "@/components/artwork/ArtworkGrid";
import { Skeleton } from "@/components/ui/skeleton";

interface RecommendationsResponse {
  items: Artwork[];
  reason: "personalized" | "curated";
}

export function RecommendationSection() {
  const { data, loading } = useApiResource<RecommendationsResponse>("/api/recommendations");
  const items = data?.items ?? [];

  // Holds the section's place while it loads, so the page below does not jump down when the works arrive.
  if (loading && items.length === 0) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">Loading recommendations</span>
        <Skeleton className="mb-2 h-3 w-28" />
        <Skeleton className="mb-6 h-9 w-64" />
        <ArtworkGridSkeleton count={3} />
      </div>
    );
  }
  if (items.length === 0) return null;

  return (
    <div>
      <p className="eyebrow mb-1">
        {data?.reason === "personalized" ? "Based on artworks you've saved" : "Curated for you"}
      </p>
      <h2 className="mb-6 font-display text-h2 text-foreground">You might also like</h2>
      <ArtworkGrid artworks={items} columns={3} />
    </div>
  );
}
