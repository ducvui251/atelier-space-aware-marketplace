import Link from "next/link";
import type { Artist } from "@/types";
import { ArtistCard } from "@/components/artist/ArtistCard";
import { FollowButton } from "@/components/artist/FollowButton";
import { Grid } from "@/components/layout/Grid";
import { Button } from "@/components/ui/button";

export function FollowedArtistsList({ artists }: { artists: Artist[] }) {
  return (
    <section aria-labelledby="followed-artists-heading">
      <h2 id="followed-artists-heading" className="font-display text-h2 text-foreground">
        Artists you follow
      </h2>
      {artists.length > 0 ? (
        <Grid columns={3} className="mt-6">
          {artists.map((artist) => (
            <div key={artist.id} className="flex flex-col items-start gap-3">
              <ArtistCard artist={artist} className="w-full" />
              <FollowButton artistId={artist.id} />
            </div>
          ))}
        </Grid>
      ) : (
        <div className="mt-4 flex flex-col items-start gap-3">
          <p className="text-body text-muted-foreground">You aren&apos;t following anyone yet</p>
          <Button variant="outline" asChild>
            <Link href="/artists">Browse artists</Link>
          </Button>
        </div>
      )}
    </section>
  );
}
