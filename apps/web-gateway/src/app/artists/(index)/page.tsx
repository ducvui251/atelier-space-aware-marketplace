import type { Metadata } from "next";
import { Users } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Grid } from "@/components/layout/Grid";
import { ArtistCard } from "@/components/artist/ArtistCard";
import { ArtistsPager } from "@/components/artist/ArtistsPager";
import { pageOfArtists } from "@/lib/artist-list";
import { toPageNumber } from "@/lib/artwork-filters";
import { EmptyState } from "@/components/ui/empty-state";
import { listArtists } from "@/lib/gateway/clients/artwork.client";
import type { Artist } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Artists",
  description:
    "Explore the working artists behind the platform, with verified profiles and studio work.",
};

export default async function ArtistsPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const { page } = await searchParams;
  const all = await listArtists().catch(() => [] as Artist[]);
  const { items: artists, page: currentPage, totalPages } = pageOfArtists(all, toPageNumber(Array.isArray(page) ? page[0] : page));

  return (
    <PageContainer className="py-10">
      <h1 className="font-display text-h1 text-foreground">
        The makers
      </h1>
      <p className="mt-4 max-w-xl text-body text-muted-foreground">
        A growing roster of working artists whose practices we verify and
        trust.
      </p>
      {artists.length > 0 ? (
        <>
          <Grid columns={3} className="mt-10">
            {artists.map((artist) => (
              <ArtistCard key={artist.id} artist={artist} />
            ))}
          </Grid>
          <div className="mt-12">
            <ArtistsPager currentPage={currentPage} totalPages={totalPages} />
          </div>
        </>
      ) : (
        <EmptyState
          icon={Users}
          className="mt-10"
          title="No artists yet"
          description="Artist profiles will appear here as they join the platform."
        />
      )}
    </PageContainer>
  );
}
