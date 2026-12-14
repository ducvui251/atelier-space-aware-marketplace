import type { Artwork } from "@/types";
import { Grid } from "@/components/layout/Grid";
import { ArtworkCard } from "./ArtworkCard";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface ArtworkGridProps {
  artworks: Artwork[];
  columns?: 2 | 3 | 4;
  className?: string;
  explore?: Record<string, { slug: string }>;
}

export function ArtworkGrid({
  artworks,
  columns = 3,
  className,
  explore,
}: ArtworkGridProps) {
  return (
    <Grid columns={columns} className={cn("grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10", className)}>
      {artworks.map((artwork, idx) => (
        <ArtworkCard key={artwork.id} artwork={artwork} priority={idx < 3} explore={explore?.[artwork.id]} />
      ))}
    </Grid>
  );
}

export function ArtworkGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <Grid columns={3} className="grid-cols-2 gap-x-3 sm:gap-x-6">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="aspect-[9/11] w-full rounded-lg" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      ))}
    </Grid>
  );
}
