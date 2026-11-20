"use client";

import { GalleryVerticalEnd } from "lucide-react";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { useApiResource } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import type { Artwork } from "@/types";

/** A small picture of the exhibition: its first hung artwork (what the public cards use), or a gallery icon when it has none yet. */
export function ExhibitionThumb({ artworkId, title, className }: { artworkId?: string; title: string; className?: string }) {
  const { data: artwork } = useApiResource<Artwork>(artworkId ? `/api/artworks/${encodeURIComponent(artworkId)}` : null);
  return (
    <div className={cn("relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground", className)}>
      {artwork?.imageUrl ? <ArtworkImage src={artwork.imageUrl} alt={title} fill sizes="56px" className="object-cover" /> : <GalleryVerticalEnd className="size-1/2" aria-hidden />}
    </div>
  );
}
