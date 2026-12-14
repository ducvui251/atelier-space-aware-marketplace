"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import type { Artwork } from "@/types";
import { cn } from "@/lib/utils";
import { artworkAspect } from "@/lib/artwork-aspect";
import { useSaved } from "@/lib/client/hooks";
import { buttonVariants } from "@/components/ui/button";
import { ArtworkImage } from "./ArtworkImage";
import { PriceDisplay } from "./PriceDisplay";
import { ExhibitionChooser } from "./ExploreSwitch";
import { SaveButton } from "./SaveButton";
import { displayableImageUrl } from "@/lib/image-hosts";

interface ArtworkCardProps {
  artwork: Artwork;
  priority?: boolean;
  className?: string;
  /** Same picture frame whatever the work's orientation. */
  uniform?: boolean;
  explore?: { slug: string; exhibitions?: { slug: string; title: string; thumbnailUrl?: string }[] };
}

export function ArtworkCard({ artwork, priority, className, uniform, explore }: ArtworkCardProps) {
  const { isSaved, toggleSaved } = useSaved();
  const live = artwork;
  const verified = live.verificationStatus === "verified";
  const unavailable = live.availability !== "available";

  return (
    <div className={explore ? cn("relative self-start", className) : className}>
    <Link
      href={`/artworks/${live.id}`}
      className="group focus-ring flex flex-col rounded-lg"
    >
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-lg bg-muted",
          // `uniform` (the home's featured row) frames every work the same, cropping to fit, so a row never has one taller card
          uniform ? artworkAspect("portrait") : artworkAspect(live.orientation),
        )}
      >
        <ArtworkImage
          src={displayableImageUrl(live.imageUrl)}
          alt={live.title}
          fill
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 33vw"
          className={cn(
            "object-cover transition-transform duration-normal [transition-timing-function:var(--ease-out)] group-hover:scale-[1.02]",
            unavailable && "opacity-70 grayscale-[35%]",
          )}
          priority={priority}
        />
        <SaveButton saved={isSaved(live.id)} onToggle={() => toggleSaved(live.id)} />
        {unavailable ? (
          <span className="absolute left-3 top-3 rounded-full bg-foreground/85 px-2.5 py-1 text-metadata font-medium capitalize text-inverse">
            {live.availability}
          </span>
        ) : null}
      </div>

      <div className="mt-4 flex flex-col gap-0.5">
        {/* uniform: the title always takes two lines of room (and no more), so a long title never makes its card taller */}
        <h3 className={cn("font-display text-body font-medium text-foreground sm:text-h3 sm:font-normal", uniform && "line-clamp-2 min-h-[2lh]")}>{live.title}</h3>
        <p className={cn("text-body-sm text-muted-foreground", uniform && "truncate")}>{live.artist}</p>
        <div className="mt-1.5">
          <PriceDisplay price={live.price} currency={live.currency} originalPrice={live.originalPrice} discountPercent={live.discountPercent} />
        </div>
        <p className="mt-1 text-caption text-subdued">
          {live.widthCm} × {live.heightCm} cm
        </p>
        <div className={cn("mt-2 flex flex-wrap items-center gap-1.5 text-caption text-muted-foreground", explore && "sm:pr-32")}>
          <span className="capitalize">
            {live.editionType === "original" ? "Original" : "Limited edition"}
          </span>
          <span aria-hidden>·</span>
          <span
            className={cn(
              "inline-flex items-center gap-1",
              verified ? "text-success-foreground" : "text-warning-foreground",
            )}
          >
            {verified ? <ShieldCheck className="size-3.5" /> : null}
            {verified ? "Verified" : "Pending review"}
          </span>
        </div>
      </div>
    </Link>
    {explore ? (
      <ExhibitionChooser
        artwork={live}
        exhibitions={explore.exhibitions ?? [{ slug: explore.slug, title: "View exhibition" }]}
        className={cn(buttonVariants({ variant: "primary", size: "sm" }), "absolute -bottom-1.5 right-0 h-7 px-3 max-sm:static max-sm:mt-2 max-sm:w-full")}
      />
    ) : null}
    </div>
  );
}
