import Image from "next/image";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { artworkAspect, layoutWidthPct } from "@/lib/artwork-aspect";
import { cn } from "@/lib/utils";
import type { Artwork, BuyerRoom, Placement } from "@/types";

/**
 * A saved layout as it looked when it was saved: the room with the framed artwork at its position and scale. Fills its (16:10,
 * relative) parent. Sizes are percentages, so it reads the same as a card thumbnail and in the dialog; only the frame differs.
 */
export function LayoutScene({ room, placement, artwork, sizes, frameClassName = "border-[10px]" }: { room: BuyerRoom; placement: Placement; artwork: Artwork; sizes: string; frameClassName?: string }) {
  return (
    <>
      <Image src={room.imageUrl ?? ""} alt={`${room.name} preview`} fill sizes={sizes} className="object-cover" />
      <div
        className="absolute -translate-x-1/2"
        style={{ width: `${layoutWidthPct(artwork.orientation, placement.scale)}%`, left: `${placement.positionX}%`, top: `${placement.positionY}%` }}
      >
        <div className={cn("relative w-full overflow-hidden rounded-sm border-surface/80 bg-muted shadow-lg", frameClassName, artworkAspect(artwork.orientation))}>
          <ArtworkImage src={artwork.imageUrl} alt={artwork.title} fill sizes={sizes} className="object-cover" />
        </div>
      </div>
    </>
  );
}
