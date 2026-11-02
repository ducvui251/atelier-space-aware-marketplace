"use client";

import * as React from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

interface ArtworkImageProps {
  src: string;
  alt: string;
  fill?: boolean;
  priority?: boolean;
  sizes?: string;
  /** next/image quality (1-100); the default 75 is visibly soft on large artwork views. */
  quality?: number;
  className?: string;
}

/**
 * next/image errors on an empty src, and the catalog read path can return
 * imageUrl: "" for an artwork with no persisted image row — render an
 * explicit placeholder instead of letting that reach <Image>.
 *
 * A picture that is still downloading when the page appears fades in as it arrives instead of popping in (an animation,
 * not a transition: a card's own hover transition on the image is left alone). It stays visible without JavaScript and
 * for pictures already in the cache; priority (above-the-fold) pictures are never hidden, so they cost nothing at load.
 */
export function ArtworkImage({ src, alt, fill, priority, sizes, quality, className }: ArtworkImageProps) {
  const [phase, setPhase] = React.useState<"shown" | "waiting" | "fading">("shown");
  const image = React.useRef<HTMLImageElement>(null);

  React.useEffect(() => {
    // Not painted yet if it is not complete, so hiding it now is invisible; it fades in when it loads.
    if (!priority && image.current && !image.current.complete) setPhase("waiting");
  }, [src, priority]);

  React.useEffect(() => {
    // It may have finished loading between the check above and this render: then no load event is coming.
    if (phase === "waiting" && image.current?.complete) setPhase("fading");
  }, [phase]);

  if (!src) {
    return (
      <div
        className={cn(
          "flex items-center justify-center bg-muted text-muted-foreground",
          fill ? "absolute inset-0" : "h-full w-full",
          className,
        )}
      >
        <div className="flex flex-col items-center gap-1.5 text-caption">
          <ImageOff className="size-6" aria-hidden />
          <span>No image</span>
        </div>
      </div>
    );
  }

  const arrived = () => setPhase((current) => (current === "waiting" ? "fading" : current));
  return (
    <Image
      ref={image}
      src={src}
      alt={alt}
      fill={fill}
      priority={priority}
      sizes={sizes}
      quality={quality}
      onLoad={arrived}
      onError={() => setPhase("shown")}
      className={cn(className, phase === "waiting" && "opacity-0", phase === "fading" && "fade-in")}
    />
  );
}
