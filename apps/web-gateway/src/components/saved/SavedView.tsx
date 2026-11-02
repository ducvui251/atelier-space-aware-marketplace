"use client";

import * as React from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { ArtworkGrid, ArtworkGridSkeleton } from "@/components/artwork/ArtworkGrid";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { RecommendationSection } from "@/components/discovery/RecommendationSection";
import { FollowedArtistsList } from "@/components/saved/FollowedArtists";
import { useAuth, useFollows, useSaved } from "@/lib/client/hooks";
import { followedSectionState, isOwnArtistProfile } from "@/lib/follow";
import { apiFetch } from "@/lib/client/api";
import { listState } from "@/lib/client/list-state";
import type { Artist } from "@/types";

/** Followed artists, fetched one by one; a failed read just drops that card. Unfollowing removes it from the list. */
function useFollowedArtists(): Artist[] | null {
  const { currentUser } = useAuth();
  const { followedArtistIds, followsLoaded } = useFollows();
  const [byId, setById] = React.useState<Record<string, Artist | null>>({});
  const key = followedArtistIds.join(",");
  React.useEffect(() => {
    if (!followsLoaded) return;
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
  }, [key, followsLoaded]);
  if (!followsLoaded || followedArtistIds.some((id) => !(id in byId))) return null;
  // Own profile filtered out in case an older self-follow row is still stored.
  return followedArtistIds.map((id) => byId[id]).filter((a): a is Artist => a !== null && !isOwnArtistProfile(currentUser, a.id));
}

export function SavedView() {
  const { items, loading } = useSaved();
  const state = listState(loading, items.length);
  const { currentUser } = useAuth();
  const { followsLoaded } = useFollows();
  const followed = useFollowedArtists();
  const followedState = followedSectionState({ currentUser, followsLoaded, artists: followed });

  return (
    <>
      <h1 className="font-display text-h1 text-foreground">Your favorite artworks</h1>
      <p className="mt-4 max-w-xl text-body text-muted-foreground">
        Artworks you have marked with a heart, kept here on this device.
      </p>

      <div className="mt-10">
        {state === "loading" ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">Loading your favorite artworks</span>
            <ArtworkGridSkeleton count={3} />
          </div>
        ) : state === "items" ? (
          <ArtworkGrid artworks={items} columns={3} />
        ) : (
          <EmptyState
            icon={Heart}
            title="No favorite artworks yet"
            description="Tap the heart on any artwork to keep it here while you decide."
            action={
              <Button variant="outline" asChild>
                <Link href="/artworks">Explore artworks</Link>
              </Button>
            }
          />
        )}
      </div>

      {followedState === "list" && followed && (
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
