import Link from "next/link";
import { isGroupExhibition, type Exhibition } from "@atelier/contracts";
import { exhibitionTypeLabel } from "@/lib/private-group-ui";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Button } from "@/components/ui/button";
import { getExhibitionRoomOption } from "./exhibition-room-options";
import { EnterExhibitionLink } from "./EnterExhibitionLink";
import { roomStillUrl } from "@/lib/entry/room-still";

interface ExhibitionCardProps {
  exhibition: Exhibition;
  /** Resolved by the caller (artwork data lives in artist-artwork, not room-preview). */
  previewImageUrl?: string;
  priority?: boolean;
}

export function ExhibitionCard({ exhibition, previewImageUrl, priority }: ExhibitionCardProps) {
  const href = exhibition.type !== "individual" && exhibition.status === "artists" ? `/exhibitions/contribute/${exhibition.id}` : `/exhibitions/${exhibition.slug}`;
  const count = exhibition.artworkCount;
  const group = isGroupExhibition(exhibition.type);
  const artistOpen = group && exhibition.status === "artists";
  const thumbnail = getExhibitionRoomOption(exhibition.roomTemplateId)?.thumbnailFile;
  const image = previewImageUrl || exhibition.scene?.imagePlacements?.[0]?.imageUrl || (thumbnail ? `/pre-made-models/${thumbnail}` : "");
  // The walk-in grows into the room's own still (or the gallery photo), the same on every way in; it starts from the picture clicked.
  const roomStill = roomStillUrl(thumbnail);

  return (
    <div data-entry-card className={`relative flex flex-col overflow-hidden rounded-lg border border-border bg-surface ${artistOpen ? "group transition-colors hover:border-foreground/40" : ""}`}>
      {artistOpen && <Link href={href} aria-label={`Edit ${exhibition.title}`} className="focus-ring absolute inset-0 z-10 rounded-lg" />}
      {(() => {
        const picture = (
          <ArtworkImage
            src={image}
            alt={exhibition.title}
            fill
            priority={priority}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-normal group-hover:scale-[1.02]"
          />
        );
        const frame = "group focus-ring relative block aspect-[4/3] w-full overflow-hidden bg-muted";
        // a card that opens a room walks the visitor straight in; one that opens a call for artists is an ordinary link
        return artistOpen ? (
          <Link href={href} tabIndex={-1} aria-hidden data-entry-image className={frame}>{picture}</Link>
        ) : (
          <EnterExhibitionLink slug={exhibition.slug} title={exhibition.title} imageUrl={roomStill} count={count} data-entry-image className={frame}>{picture}</EnterExhibitionLink>
        );
      })()}
      <div className="flex flex-col gap-1 p-5">
        <p className="eyebrow text-muted-foreground">{exhibition.contentKind === "ai" ? "AI exhibition · " : ""}{group ? exhibition.status === "artists" ? `${exhibitionTypeLabel(exhibition.type)} · ${exhibition.type === "private" ? "Open for members" : "Open for Artists"}` : `${exhibitionTypeLabel(exhibition.type)} · Public` : "Curated Exhibition"}</p>
        <h3 className="font-display text-h3 text-foreground">{exhibition.title}</h3>
        <p className="text-body-sm text-muted-foreground">
          {count} {count === 1 ? "artwork" : "artworks"}
        </p>
        {group && <p className="mt-1 text-body-sm text-muted-foreground">{exhibition.themeStyle ? `${exhibition.themeStyle} · ` : ""}{exhibition.status === "artists" ? `${Math.max(0, (exhibition.totalSlots ?? 0) - count)} positions available` : "Open to everyone"}</p>}
        {exhibition.description ? (
          <p className="mt-1 line-clamp-2 text-body-sm text-muted-foreground">{exhibition.description}</p>
        ) : null}
        <Button asChild variant="outline" size="sm" className="mt-3 w-fit">
          {artistOpen ? <span>Edit</span> : <EnterExhibitionLink slug={exhibition.slug} title={exhibition.title} imageUrl={roomStill} count={count}>Enter Exhibition</EnterExhibitionLink>}
        </Button>
      </div>
    </div>
  );
}
