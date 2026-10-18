import { cn } from "@/lib/utils";
import { STAGE_ROOMS, STAGE_WIDTHS, type GlassPhoto } from "@/lib/stage/stage-rooms";

/** A room photo, softened and dimmed, behind a glass page (SiteChrome gives it data-stage="sheet"; the glass tokens come from that theme). */
export function GlassBackdrop({ photo, className }: { photo: GlassPhoto; className?: string }) {
  const stem = STAGE_ROOMS.find((r) => r.id === photo)!.image; // the room's still, as on its tab
  const srcSet = (ext: string) => STAGE_WIDTHS.map((w) => `${stem}-${w}.${ext} ${w}w`).join(", ");
  return (
    <div className={cn("glass-backdrop", className)} aria-hidden="true">
      <picture>
        <source type="image/avif" srcSet={srcSet("avif")} sizes="100vw" />
        <img src={`${stem}-${STAGE_WIDTHS[0]}.webp`} srcSet={srcSet("webp")} sizes="100vw" alt="" draggable={false} />
      </picture>
    </div>
  );
}
