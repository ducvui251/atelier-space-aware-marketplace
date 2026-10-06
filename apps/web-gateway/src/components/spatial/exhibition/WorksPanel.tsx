"use client";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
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
                  <button type="button" onClick={() => onGo(work)} className="focus-ring flex w-full flex-col rounded-md border border-border bg-surface p-3 text-left hover:bg-muted">
                    <span className="text-body-sm font-medium text-foreground">{work.artwork.title}</span>
                    <span className="text-caption text-muted-foreground">{work.artwork.artist}{status ? ` · ${status}` : ""}</span>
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
