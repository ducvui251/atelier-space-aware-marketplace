"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, GalleryHorizontalEnd, X } from "lucide-react";
import type { ExploreStatus } from "@atelier/contracts";
import type { Artwork } from "@/types";
import { useApiResource } from "@/lib/client/hooks";
import { glassVars } from "@/lib/stage/stage-glass";
import { entryActions } from "@/lib/entry/entry-store";
import { roomStillFromThumbnail } from "@/lib/entry/room-still";
import { cn } from "@/lib/utils";
import { ArtworkImage } from "./ArtworkImage";

type ExhibitionRef = { slug: string; title: string; thumbnailUrl?: string };

// Portals sit outside SiteChrome, so carry the page's glass palette with them.
const chooserTheme = {
  ...glassVars(),
  "--foreground": "var(--glass-text)",
  "--muted-foreground": "var(--glass-text-muted)",
  "--border": "var(--glass-border)",
  "--muted": "var(--glass-highlight)",
  "--ring": "var(--glass-text)",
} as CSSProperties;

export function ExhibitionChooser({ artwork, exhibitions, className }: {
  artwork: Artwork;
  exhibitions: ExhibitionRef[];
  className?: string;
}) {
  if (!exhibitions.length) return null;
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" aria-label={`Explore more: ${artwork.title}`}
          className={cn("focus-ring inline-flex items-center gap-2 rounded-full text-label font-medium text-foreground", className)}>
          Explore more <span className="text-caption">({exhibitions.length})</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <Dialog.Content style={chooserTheme}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[min(92vw,560px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-[var(--glass-header)] text-foreground shadow-[var(--glass-shadow)] backdrop-blur-[var(--glass-blur)] backdrop-saturate-[var(--glass-saturate)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0">
        <div className="border-b border-border p-6 pr-16 sm:p-8 sm:pr-16">
          <p className="mb-3 flex items-center gap-2 text-caption uppercase tracking-widest text-muted-foreground"><GalleryHorizontalEnd className="size-4" /> In the galleries</p>
          <Dialog.Title className="font-display text-h2">Explore exhibitions</Dialog.Title>
          <Dialog.Description className="mt-3 text-body-sm text-muted-foreground">Choose an exhibition featuring <span className="font-medium text-foreground">{artwork.title}</span>.</Dialog.Description>
          <p className="mt-3 text-caption text-muted-foreground">{exhibitions.length} {exhibitions.length === 1 ? "exhibition" : "exhibitions"} to explore</p>
        </div>
        <ul className="flex min-h-0 flex-col gap-3 overflow-y-auto p-6 sm:p-8">
          {exhibitions.map(exhibition => (
            <li key={exhibition.slug}>
              <Link href={`/exhibitions/${encodeURIComponent(exhibition.slug)}?artwork=${encodeURIComponent(artwork.id)}`}
                onClick={(event) => {
                  // the picture the visitor just chose grows into the room (the link itself still navigates)
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  const box = event.currentTarget.querySelector("span")?.getBoundingClientRect();
                  entryActions.begin({
                    href: event.currentTarget.getAttribute("href") ?? "",
                    title: exhibition.title,
                    imageUrl: roomStillFromThumbnail(exhibition.thumbnailUrl),
                    placeholderUrl: event.currentTarget.querySelector("img")?.currentSrc || undefined,
                    from: box ? { left: box.left, top: box.top, width: box.width, height: box.height } : null,
                  });
                }}
                className="focus-ring group flex items-center gap-3 rounded-lg border border-border bg-[var(--glass-surface)] p-3 transition-colors hover:bg-muted sm:gap-4">
                <span className="relative h-20 w-24 shrink-0 overflow-hidden rounded-md bg-muted sm:h-24 sm:w-32">
                  {exhibition.thumbnailUrl ? (
                    <ArtworkImage src={exhibition.thumbnailUrl} alt="" fill sizes="(max-width: 640px) 96px, 128px" className="object-cover transition-transform duration-normal group-hover:scale-105 motion-reduce:transform-none" />
                  ) : (
                    <span className="flex h-full items-center justify-center text-muted-foreground"><GalleryHorizontalEnd aria-hidden className="size-8" /></span>
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className="break-words font-display text-h3">{exhibition.title}</span>
                  <span className="text-caption text-muted-foreground">View exhibition</span>
                </span>
                <ArrowUpRight aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none" />
              </Link>
            </li>
          ))}
        </ul>
        <Dialog.Close className="focus-ring absolute right-4 top-4 flex size-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          <X className="size-4" /><span className="sr-only">Close</span>
        </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ExploreSwitch({ artwork }: { artwork: Artwork }) {
  const { data } = useApiResource<{ items: ExploreStatus[] }>(`/api/artworks/explore?ids=${encodeURIComponent(artwork.id)}`);
  const status = data?.items.find(item => item.artworkId === artwork.id);
  return <ExhibitionChooser artwork={artwork}
    exhibitions={status?.exhibitions ?? (status?.exhibition ? [status.exhibition] : [])} />;
}
