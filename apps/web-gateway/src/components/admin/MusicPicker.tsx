"use client";

import * as React from "react";
import { FilterSelect } from "@/components/ui/filter-select";

/** Choose a track from the library with the site's rounded dropdown. A choice that no longer exists shows as the none option. */
export function MusicPicker({
  tracks,
  value,
  onChange,
  noneLabel,
  disabled,
}: {
  tracks: { id: string; title: string }[];
  value: string | null;
  onChange: (trackId: string | null) => void;
  noneLabel: string;
  disabled?: boolean;
}) {
  const current = tracks.some((track) => track.id === value) ? (value as string) : "";
  return (
    <FilterSelect
      ariaLabel="Music"
      value={current}
      options={[{ value: "", label: noneLabel }, ...tracks.map((track) => ({ value: track.id, label: track.title }))]}
      onChange={(trackId) => onChange(trackId || null)}
      disabled={disabled}
    />
  );
}
