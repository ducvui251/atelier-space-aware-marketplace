import Link from "next/link";
import { ArrowRight, ImageOff } from "lucide-react";
import { Hero } from "@/components/home/Hero";
import { StyleTiles } from "@/components/home/StyleTiles";
import { MoodTiles, type MoodTile } from "@/components/home/MoodTiles";
import { PickedForYou } from "@/components/home/PickedForYou";
import { SpaceTeaser } from "@/components/home/SpaceTeaser";
import { Section } from "@/components/layout/Section";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { PageContainer } from "@/components/layout/PageContainer";
import { Grid } from "@/components/layout/Grid";
import { ArtworkCard } from "@/components/artwork/ArtworkCard";
import { ArtistCard } from "@/components/artist/ArtistCard";
import { CollectionCard } from "@/components/collection/CollectionCard";
import { TopViewedCarousel } from "@/components/home/TopViewedCarousel";
import { DISCOVER_GRID, DISCOVER_SECTION } from "@/components/home/carousel";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { listCollections } from "@/lib/gateway/clients/catalog.client";
import { listArtists, listArtworks, listArtworksByIds } from "@/lib/gateway/clients/artwork.client";
import { readTopViewed, resolveTopViewed } from "@/lib/gateway/top-viewed";
import { getMoodSummary } from "@/lib/gateway/clients/recommendation.client";
import { MOODS } from "@atelier/contracts";
import { cn } from "@/lib/utils";
import type { Artist, Artwork, Collection } from "@/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // four reads in parallel; only the 10 available works the Featured grid and the carousel fallback need (not the whole catalog)
  const [pool, ranked, collections, artists, moods] = await Promise.all([
    listArtworks({ availability: "available", limit: 10 }).catch(() => [] as Artwork[]),
    readTopViewed(), // never rejects: null on any failure
    listCollections().catch(() => [] as Collection[]),
    listArtists().catch(() => [] as Artist[]),
    getMoodSummary().catch(() => null), // optional: without it the mood tiles show without pictures or counts
  ]);
  // the ranked ids and the mood covers are looked up by id (one small query) instead of searching a full catalog list
  const coverIds = (moods?.items ?? []).flatMap((item) => (item.coverArtworkId ? [item.coverArtworkId] : []));
  const lookupIds = [...new Set([...(ranked ?? []).map((r) => r.artworkId), ...coverIds])];
  const lookedUp = lookupIds.length ? await listArtworksByIds(lookupIds).catch(() => [] as Artwork[]) : [];
  const rankedIds = new Set((ranked ?? []).map((r) => r.artworkId));
  const rankedWorks = lookedUp.filter((work) => rankedIds.has(work.id));
  const byId = new Map(lookedUp.map((work) => [work.id, work]));
  const moodTiles: MoodTile[] = MOODS.map(({ slug }) => {
    const item = moods?.items.find((entry) => entry.mood === slug);
    const cover = item?.coverArtworkId ? byId.get(item.coverArtworkId) : undefined;
    return { mood: slug, count: item?.count ?? null, imageUrl: cover?.imageUrl ?? null, coverTitle: cover?.title ?? null };
  });
  const top = resolveTopViewed(ranked, rankedWorks, 10, pool);
  const featured = pool.slice(0, 6);
  const live = top.some((i) => i.views !== null); // a real ranking, not the featured fallback

  return (
    <>
      {/* paper hero: hidden while the photo stage is on, shown again if the stills fail */}
      <div data-stage-hide>
        <Hero />
      </div>

      {/* Most viewed: the heading left, the carousel right (below the heading on phones) */}
      <Section spacing="compact" className={cn(top.length > 0 && DISCOVER_SECTION)}>
        <PageContainer>
          {/* each child is a reveal leaf (the carousel card is its own leaf); the left column only times its header */}
          <div data-reveal-stagger="" className={cn("grid gap-10", top.length > 0 && DISCOVER_GRID)}>
            <div data-reveal-stagger="">
              <p className="eyebrow">Discover</p>
              <h2 className="mt-5 max-w-lg font-display text-h1 text-foreground text-balance">{live ? "Top artworks being viewed" : "Featured artworks"}</h2>
              <p className="mt-5 max-w-md text-body-lg text-muted-foreground text-balance">
                {live ? "The works visitors have opened most over the last 30 days." : "A first look at what is available right now."} Use the sides of the picture to step through.
              </p>
              {/* glass buttons are leaves of their own: a revealing row would cut them off from the photo until it settles */}
              <div data-reveal-stagger="" className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg">
                  <Link href="/artworks">
                    Explore all artworks
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/exhibitions">Walk an exhibition</Link>
                </Button>
              </div>
            </div>
            <TopViewedCarousel items={top} />
          </div>
        </PageContainer>
      </Section>

      {/* Browse by mood: a feeling first, for visitors who do not know names of artists or movements */}
      <Section spacing="compact">
        <PageContainer>
          <SectionHeader
            eyebrow="Browse by mood"
            title="How should your room feel?"
            description="Start with a feeling, then refine by size, colour and budget."
          />
          <div className="mt-10">
            <MoodTiles tiles={moodTiles} />
          </div>
        </PageContainer>
      </Section>

      {/* Picked for you: only once this visitor has done something to go on */}
      <PickedForYou />

      {/* Featured artworks */}
      <Section spacing="generous">
        <PageContainer>
          <SectionHeader
            eyebrow="Featured"
            title="Works worth a second look"
            description="A small, considered selection from right now."
            action={
              <Button variant="ghost" asChild>
                <Link href="/artworks">
                  View all
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            }
          />
          {featured.length > 0 ? (
            <Grid columns={3} className="mt-10">
              {featured.map((artwork, idx) => (
                <ArtworkCard key={artwork.id} artwork={artwork} priority={idx < 3} uniform />
              ))}
            </Grid>
          ) : (
            <EmptyState
              icon={ImageOff}
              className="mt-10"
              title="No featured works yet"
              description="The catalog is being prepared. Please check back soon."
              action={
                <Button variant="outline" asChild>
                  <Link href="/artworks">Browse the catalog</Link>
                </Button>
              }
            />
          )}
        </PageContainer>
      </Section>

      {/* Browse by style */}
      <Section spacing="compact">
        <PageContainer>
          <SectionHeader
            eyebrow="Browse"
            title="Browse by style"
            description="How a work is made or what it shows."
          />
          <div className="mt-10">
            <StyleTiles />
          </div>
        </PageContainer>
      </Section>

      {/* Curated collections */}
      <Section id="collections" spacing="generous">
        <PageContainer>
          <SectionHeader
            eyebrow="Collections"
            title="Curated collections"
            description="Hand-picked groupings by a small editorial team."
            action={
              <Button variant="ghost" asChild>
                <Link href="/collections">
                  View all
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            }
          />
          {collections.length > 0 ? (
            <Grid columns={4} className="mt-10">
              {collections.map((collection) => (
                <CollectionCard key={collection.id} collection={collection} />
              ))}
            </Grid>
          ) : (
            <EmptyState
              icon={ImageOff}
              className="mt-10"
              title="No collections yet"
              description="Curated collections will appear here once the editorial team publishes them."
            />
          )}
        </PageContainer>
      </Section>

      {/* Art for your space */}
      <Section spacing="compact">
        <PageContainer>
          <SpaceTeaser />
        </PageContainer>
      </Section>

      {/* Featured artists */}
      <Section spacing="generous">
        <PageContainer>
          <SectionHeader
            eyebrow="Artists"
            title="Meet the artists"
            description="Working artists whose studios and stories we trust."
            action={
              <Button variant="ghost" asChild>
                <Link href="/artists">
                  All artists
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            }
          />
          {artists.length > 0 ? (
            <Grid columns={2} className="mt-10 lg:grid-cols-3">
              {artists.slice(0, 3).map((artist) => (
                <ArtistCard key={artist.id} artist={artist} />
              ))}
            </Grid>
          ) : (
            <EmptyState
              icon={ImageOff}
              className="mt-10"
              title="No artists yet"
              description="Artist profiles will appear here as they join the platform."
            />
          )}
        </PageContainer>
      </Section>
    </>
  );
}
