"use client";

import * as React from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { ArtworkGrid } from "@/components/artwork/ArtworkGrid";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { RecommendationSection } from "@/components/discovery/RecommendationSection";
import { FollowedArtistsList } from "@/components/saved/FollowedArtists";
import { useFollows, useSaved } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import type { Artist } from "@/types";

/** Followed artists, fetched one by one; a failed read just drops that card. Unfollowing removes it from the list. */
function useFollowedArtists(): Artist[] | null {
  const { followedArtistIds } = useFollows();
  const [byId, setById] = React.useState<Record<string, Artist | null>>({});
  const key = followedArtistIds.join(",");
  React.useEffect(() => {
    const missing = followedArtistIds.filter((id) => !(id in byId));
    if (missing.length === 0) return;
    let cancelled = false;
    Promise.all(
      missing.map((id) => apiFetch<Artist>(`/api/artists/${encodeURIComponent(id)}`).catch(() => null)),
    ).then((found) => {
      if (!cancelled) setById((prev) => ({ ...prev, ...Object.fromEntries(missing.map((id, i) => [id, found[i]])) }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (followedArtistIds.some((id) => !(id in byId))) return null;
  return followedArtistIds.map((id) => byId[id]).filter((a): a is Artist => Boolean(a));
}

export function SavedView() {
  const { items } = useSaved();
  const followed = useFollowedArtists();

  return (
    <>
      <h1 className="font-display text-h1 text-foreground">Saved</h1>
      <p className="mt-4 max-w-xl text-body text-muted-foreground">
        Artworks you have set aside, saved on this device.
      </p>

      <div className="mt-10">
        {items.length > 0 ? (
          <ArtworkGrid artworks={items} columns={3} />
        ) : (
          <EmptyState
            icon={Heart}
            title="Nothing saved yet"
            description="Tap the heart on any artwork to keep it here while you decide."
            action={
              <Button variant="outline" asChild>
                <Link href="/artworks">Explore artworks</Link>
              </Button>
            }
          />
        )}
      </div>

      {followed && (
        <div className="mt-16 border-t border-border pt-10">
          <FollowedArtistsList artists={followed} />
        </div>
      )}

      <div className="mt-16 border-t border-border pt-10">
        <RecommendationSection />
      </div>
    </>
  );
}
