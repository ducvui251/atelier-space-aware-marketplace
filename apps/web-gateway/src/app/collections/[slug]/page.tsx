import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ImageOff } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Grid } from "@/components/layout/Grid";
import { ArtworkImage } from "@/components/artwork/ArtworkImage";
import { ArtworkCard } from "@/components/artwork/ArtworkCard";
import { EmptyState } from "@/components/ui/empty-state";
import { getCollection } from "@/lib/gateway/clients/catalog.client";

interface CollectionDetailPageProps {
  params: Promise<{ slug: string }>;
}

// Collections are catalog-service-backed like an artwork's own detail page,
// so params resolve per-request rather than at build time.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: CollectionDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await getCollection(slug);
  return {
    title: result ? result.collection.title : "Collection",
    description: result ? result.collection.description : undefined,
  };
}

export default async function CollectionDetailPage({ params }: CollectionDetailPageProps) {
  const { slug } = await params;
  const result = await getCollection(slug);
  if (!result) notFound();
  const { collection, artworks } = result;

  return (
    <>
      <div className="relative h-[38vh] min-h-[280px] w-full overflow-hidden bg-muted">
        <ArtworkImage src={collection.imageUrl} alt={collection.title} fill priority className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-foreground/60 via-foreground/10 to-transparent" />
      </div>

      <PageContainer className="py-10">
        <Link
          href="/#collections"
          className="focus-ring inline-flex items-center gap-2 text-body-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Back to collections
        </Link>

        <h1 className="mt-6 font-display text-h1 text-foreground">{collection.title}</h1>
        <p className="mt-3 max-w-2xl text-body text-muted-foreground">{collection.description}</p>
        <p className="mt-2 text-caption text-subdued">
          {collection.artworkCount} work{collection.artworkCount === 1 ? "" : "s"} · Curated by Atelier
        </p>

        <div className="mt-10">
          {artworks.length === 0 ? (
            <EmptyState icon={ImageOff} title="Nothing in this collection yet" description="Check back soon." />
          ) : (
            <Grid columns={4}>
              {artworks.map((artwork, index) => (
                <ArtworkCard key={artwork.id} artwork={artwork} priority={index < 4} />
              ))}
            </Grid>
          )}
        </div>
      </PageContainer>
    </>
  );
}
