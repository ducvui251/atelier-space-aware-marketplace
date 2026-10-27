"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Heart, HeartHandshake } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/client/hooks";
import { loginHref } from "@/lib/utils";
import { isOwnArtistProfile } from "@/lib/follow";

export function FollowButton({ artistId }: { artistId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const { currentUser, isFollowing, toggleFollow } = useAppState();
  const following = isFollowing(artistId);
  // One request at a time: the endpoint toggles, so a double-click would follow then unfollow.
  const [busy, setBusy] = React.useState(false);

  async function onClick() {
    if (!currentUser) {
      router.push(loginHref(pathname));
      return;
    }
    setBusy(true);
    try {
      await toggleFollow(artistId);
    } catch {
      // state is only updated on success, so the button simply stays as it was
    } finally {
      setBusy(false);
    }
  }

  if (isOwnArtistProfile(currentUser, artistId)) return null;

  return (
    <Button
      variant={following ? "outline" : "secondary"}
      disabled={busy}
      aria-pressed={following}
      onClick={onClick}
      className="group"
    >
      {following ? <HeartHandshake className="size-4" /> : <Heart className="size-4" />}
      {following ? (
        <>
          <span className="group-hover:hidden">Following</span>
          <span className="hidden group-hover:inline">Unfollow</span>
        </>
      ) : (
        "Follow artist"
      )}
    </Button>
  );
}
