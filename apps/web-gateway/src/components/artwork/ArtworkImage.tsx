"use client";

import * as React from "react";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { phaseAfter, type ImagePhase } from "./image-phase";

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
 * not a transition: a card's own hover transition on the image is left alone, and a dimmed sold card ends at its own
 * opacity). It stays visible without JavaScript and for pictures already in the cache; priority (above-the-fold)
 * pictures are never hidden, so they cost nothing at load. No `onError` prop: next/image re-assigns `img.src` whenever
 * that prop is set (and each time it changes), which would reload every picture on every render; errors are heard on
 * the element itself instead.
 */
export function ArtworkImage({ src, alt, fill, priority, sizes, quality, className }: ArtworkImageProps) {
  const [phase, setPhase] = React.useState<ImagePhase>("shown");
  const image = React.useRef<HTMLImageElement>(null);

  React.useEffect(() => {
    const el = image.current;
    if (!el || priority) return;
    // A picture that is not complete has painted nothing yet, so hiding it now is invisible; one that is complete is left alone.
    setPhase((current) => phaseAfter(el.complete ? "complete" : "pending", current));
    const failed = () => setPhase((current) => phaseAfter("failed", current));
    el.addEventListener("error", failed, { once: true });
    return () => el.removeEventListener("error", failed);
  }, [src, priority]);

  React.useEffect(() => {
    // It may have finished loading between the check above and this render: then no load event is coming.
    if (phase === "waiting" && image.current?.complete) setPhase((current) => phaseAfter("complete", current));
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

  return (
    <Image
      ref={image}
      src={src}
      alt={alt}
      fill={fill}
      priority={priority}
      sizes={sizes}
      quality={quality}
      onLoad={() => setPhase((current) => phaseAfter("loaded", current))}
      // inline, so it beats a class that sets the picture's own opacity (a sold card's opacity-70)
      style={phase === "waiting" ? { opacity: 0 } : undefined}
      className={cn(className, phase === "fading" && "image-arrive")}
    />
  );
}
