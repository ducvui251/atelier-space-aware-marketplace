"use client";

import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { Artwork } from "@atelier/contracts";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/utils";

interface ArtworkSpotlightProps {
  artwork: Artwork | null;
  onClose: () => void;
}

const AVAILABILITY_VARIANT: Record<Artwork["availability"], "success" | "warning" | "destructive"> = {
  available: "success",
  reserved: "warning",
  sold: "destructive",
};

/**
 * Clicking a work in the room spotlights it: the room dims and the work's own image (never cropped
 * or stretched) is shown large beside its details, the way Artsteps does. Esc, the X or a click
 * outside closes it and returns to the room.
 */
export function ArtworkSpotlight({ artwork, onClose }: ArtworkSpotlightProps) {
  return (
    <DialogPrimitive.Root open={artwork !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/60 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[min(96vw,64rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-md border border-border bg-background shadow-lg duration-normal data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 md:flex-row"
        >
          {artwork ? (
            <>
              <div className="relative min-h-[40vh] flex-1 bg-muted md:min-h-[70vh]">
                <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes="(min-width: 768px) 60vw, 96vw" quality={90} className="object-contain p-4" />
              </div>
              <div className="flex w-full flex-col gap-4 overflow-y-auto p-6 md:w-96 md:shrink-0">
                <DialogPrimitive.Title className="pr-8 text-h3 font-medium text-foreground">{artwork.title}</DialogPrimitive.Title>
                <p className="text-body-sm text-muted-foreground">{artwork.artist}</p>
                <Badge variant={AVAILABILITY_VARIANT[artwork.availability]} className="w-fit capitalize">{artwork.availability}</Badge>
                {artwork.description ? <p className="text-body-sm text-muted-foreground">{artwork.description}</p> : null}
                <dl className="flex flex-col gap-3 text-body-sm">
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Dimensions</dt>
                    <dd className="text-right text-foreground">{artwork.widthCm} × {artwork.heightCm} cm</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Artwork type</dt>
                    <dd className="text-right text-foreground">{artwork.medium}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-muted-foreground">Price</dt>
                    <dd className="text-right text-foreground">{formatPrice(artwork.price, artwork.currency)}</dd>
                  </div>
                </dl>
                <div className="mt-auto flex flex-col gap-2 pt-2">
                  <Button asChild><Link href={`/artworks/${artwork.id}`}>View artwork</Link></Button>
                  <Button asChild variant="outline"><Link href={`/artists/${artwork.artistId}`}>View artist</Link></Button>
                </div>
              </div>
            </>
          ) : null}
          <DialogPrimitive.Close className="focus-ring absolute right-3 top-3 flex size-11 items-center justify-center rounded-md bg-surface/90 text-foreground transition-colors hover:bg-muted">
            <X className="size-5" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
