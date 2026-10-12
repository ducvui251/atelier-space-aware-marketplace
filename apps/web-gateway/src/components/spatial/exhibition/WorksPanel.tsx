"use client";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { displayableImageUrl } from "@/lib/image-hosts";
import type { PlacedArtwork } from "./ExhibitionLiveScene";
import { availabilityLabel } from "./viewer-input";

interface WorksPanelProps {
  open: boolean;
  works: PlacedArtwork[];
  onClose: () => void;
  onGo: (work: PlacedArtwork) => void;
}

/** Every placed work as a button list: the keyboard / screen-reader way to reach a work, and a shortcut for everyone else. */
export function WorksPanel({ open, works, onClose, onGo }: WorksPanelProps) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent>
        <SheetTitle>Works in this exhibition</SheetTitle>
        {works.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">No works placed yet</p>
        ) : (
          <ul className="flex flex-col gap-2 overflow-y-auto">
            {works.map((work) => {
              const status = availabilityLabel(work.artwork.availability);
              return (
                <li key={work.placement.id}>
                  <button type="button" onClick={() => onGo(work)} className="focus-ring flex w-full items-center gap-3 rounded-md border border-border bg-surface p-3 text-left hover:bg-muted">
                    <span aria-hidden className="relative size-14 shrink-0 overflow-hidden rounded bg-muted">
                      <ArtworkImage src={displayableImageUrl(work.artwork.imageUrl)} alt="" fill sizes="56px" className="object-contain" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="break-words text-body-sm font-medium text-foreground">{work.artwork.title}</span>
                      <span className="text-caption text-muted-foreground">{work.artwork.artist}{status ? ` · ${status}` : ""}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
