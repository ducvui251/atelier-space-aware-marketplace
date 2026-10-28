import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Section } from "@/components/layout/Section";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Grid } from "@/components/layout/Grid";
import { ArtworkCard } from "@/components/artwork/ArtworkCard";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { Badge } from "@/components/ui/badge";
import { FollowButton } from "@/components/artist/FollowButton";
import { ExhibitionCard } from "@/components/exhibitions/ExhibitionCard";
import { findArtist, findArtwork, listArtistArtworks } from "@/lib/gateway/clients/artwork.client";
import { listPublishedExhibitionsByCreator } from "@/lib/gateway/clients/exhibition.client";
import { displayableImageUrl } from "@/lib/image-hosts";

interface ArtistProfileProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ page?: string }>;
}

// An artist can have ~900 works; rendering them all at once took ~6s to server-render.
const WORKS_PER_PAGE = 24;

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: ArtistProfileProps): Promise<Metadata> {
  const { id } = await params;
  const artist = await findArtist(id);
  return {
    title: artist ? artist.displayName : "Artist",
    description: artist?.bio,
  };
}

export default async function ArtistProfilePage({
  params,
  searchParams,
}: ArtistProfileProps) {
  const { id } = await params;
  const requestedPage = Number((await searchParams)?.page) || 1;
  const artist = await findArtist(id);
  // Unverified/rejected profiles aren't ready for public viewing (the same
  // rule already enforced for artworks and for /artists and the homepage's
  // listArtists() calls) - findArtist() itself stays unfiltered since
  // verification-service needs it to look up a still-pending artist by id.
  if (!artist || artist.verificationStatus !== "verified") notFound();

  const [artistArtworks, exhibitions] = await Promise.all([
    // Only this artist's works — listArtworks() pulled the entire 4,600-row
    // catalog (3.5MB+) just to filter it here, which timed the page out.
    listArtistArtworks(artist.id),
    // Exhibitions are a secondary section — a room-preview outage must not
    // take down the whole artist profile.
    // A suspended host's private group rooms are not shown to the public.
    listPublishedExhibitionsByCreator(artist.id).then(items => items.filter(item => item.type !== "private" || !artist.suspended)).catch(() => []),
  ]);
  const verifiedWorks = artistArtworks.items.filter((a) => a.verificationStatus === "verified");
  const totalPages = Math.max(1, Math.ceil(verifiedWorks.length / WORKS_PER_PAGE));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const works = verifiedWorks.slice((page - 1) * WORKS_PER_PAGE, page * WORKS_PER_PAGE);
  const previewImageUrls = await Promise.all(
    exhibitions.map(async (exhibition) =>
      exhibition.previewArtworkId
        ? displayableImageUrl((await findArtwork(exhibition.previewArtworkId).catch(() => null))?.imageUrl)
        : "",
    ),
  );

  return (
    <>
      <PageContainer className="py-10">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          {/* Portrait */}
          <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xl bg-muted lg:sticky lg:top-24 lg:self-start">
            <ArtworkImage
              src={artist.imageUrl}
              alt={`Portrait of ${artist.displayName}`}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 40vw"
              className="object-cover"
            />
          </div>

          {/* Bio */}
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-display text-h1 text-foreground">
                {artist.displayName}
              </h1>
              <Badge variant="success">Verified artist</Badge>
            </div>
            <p className="mt-3 inline-flex items-center gap-1.5 text-body text-muted-foreground">
              <MapPin className="size-4" />
              {artist.location} · {artist.nationality}
            </p>
            <div className="mt-4">
              <FollowButton artistId={artist.id} />
            </div>
            <p className="mt-6 text-body-lg text-muted-foreground text-balance">
              {artist.bio}
            </p>

            <div className="mt-8">
              <h2 className="font-display text-h2 text-foreground">About</h2>
              <p className="mt-3 text-body text-muted-foreground">
                {artist.displayName} works from a studio in {artist.location},
                producing {artist.nationality.toLowerCase()}-born work with a
                patient, observation-first eye. Their practice moves between
                canvas, paper, and print.
              </p>
            </div>

          </div>
        </div>
      </PageContainer>

      {exhibitions.length > 0 ? (
        <Section spacing="generous" className="border-t border-border">
          <PageContainer>
            <SectionHeader
              eyebrow="Exhibitions"
              title={`Exhibitions by ${artist.displayName}`}
              description="Walk through the artist's curated 3D shows."
            />
            <Grid columns={3} className="mt-10">
              {exhibitions.map((exhibition, index) => (
                <ExhibitionCard
                  key={exhibition.id}
                  exhibition={exhibition}
                  previewImageUrl={previewImageUrls[index]}
                />
              ))}
            </Grid>
          </PageContainer>
        </Section>
      ) : null}

      {works.length > 0 ? (
        <Section spacing="generous">
          <PageContainer>
            <SectionHeader
              eyebrow="Works"
              title={`Artworks by ${artist.displayName}`}
            />
            <Grid columns={3} className="mt-10">
              {works.map((artwork) => (
                <ArtworkCard key={artwork.id} artwork={artwork} />
              ))}
            </Grid>
            {totalPages > 1 ? (
              <nav aria-label="Artwork pages" className="mt-10 flex items-center justify-center gap-4 text-body-sm">
                {page > 1 ? (
                  <Link href={`?page=${page - 1}`} className="focus-ring rounded-full border border-border px-4 py-2 hover:bg-muted">Previous</Link>
                ) : null}
                <span className="text-muted-foreground">Page {page} of {totalPages} · {verifiedWorks.length} works</span>
                {page < totalPages ? (
                  <Link href={`?page=${page + 1}`} className="focus-ring rounded-full border border-border px-4 py-2 hover:bg-muted">Next</Link>
                ) : null}
              </nav>
            ) : null}
          </PageContainer>
        </Section>
      ) : null}
    </>
  );
}
