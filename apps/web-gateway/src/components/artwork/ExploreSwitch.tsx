"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ExploreStatus } from "@atelier/contracts";
import type { Artwork } from "@/types";
import { cn } from "@/lib/utils";
import { useApiResource } from "@/lib/client/hooks";

/** Shown to everyone, only for artworks that sit in a published exhibition; flipping it ON enters that exhibition. */
export function ExploreSwitch({ artwork }: { artwork: Artwork }) {
  const router = useRouter();
  const { data } = useApiResource<{ items: ExploreStatus[] }>(`/api/artworks/explore?ids=${artwork.id}`);
  const [checked, setChecked] = React.useState(false);
  const navigating = React.useRef(false);
  const exhibition = data?.items.find((i) => i.artworkId === artwork.id)?.exhibition;
  if (!exhibition) return null;

  function onClick() {
    if (navigating.current || !exhibition) return;
    navigating.current = true;
    setChecked(true);
    router.push(`/exhibitions/${encodeURIComponent(exhibition.slug)}?artwork=${artwork.id}`);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onClick}
      className="focus-ring inline-flex items-center gap-2 rounded-full text-label font-medium text-foreground"
    >
      <span
        aria-hidden
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full border border-border-strong transition-colors duration-normal",
          checked ? "bg-primary" : "bg-muted",
        )}
      >
        <span
          className={cn(
            "absolute left-0.5 top-0.5 size-4.5 rounded-full bg-primary-foreground shadow-xs transition-transform duration-normal [transition-timing-function:var(--ease-out)]",
            checked && "translate-x-4",
          )}
        />
      </span>
      Explore more
    </button>
  );
}
