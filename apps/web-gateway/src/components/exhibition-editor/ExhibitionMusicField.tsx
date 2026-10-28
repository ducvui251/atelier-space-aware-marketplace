"use client";

import * as React from "react";
import type { MusicTrack } from "@atelier/contracts";
import { MusicPicker } from "@/components/admin/MusicPicker";
import { useApiResource } from "@/lib/client/hooks";

/** The track this exhibition plays, chosen from the tracks the admin has uploaded. Artists can pick, never add. */
export function ExhibitionMusicField({ musicTrackId, disabled, onChange }: { musicTrackId: string | null; disabled: boolean; onChange: (trackId: string | null) => void }) {
  const { data } = useApiResource<{ items: MusicTrack[] }>("/api/music/tracks");
  return (
    <div className="grid gap-1.5 text-caption font-medium text-foreground">
      Music
      <MusicPicker tracks={data?.items ?? []} value={musicTrackId} onChange={onChange} noneLabel="Use homepage music" disabled={disabled || !data} />
      <span className="font-normal text-muted-foreground">Plays while visitors are in this exhibition.</span>
    </div>
  );
}
