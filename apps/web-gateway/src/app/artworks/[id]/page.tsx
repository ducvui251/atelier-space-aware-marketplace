import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArtworkDetailClient } from "@/components/artwork/ArtworkDetailClient";
import { ServiceClientError } from "@/lib/gateway/http-client";
import {
  findArtist,
  findArtwork,
  listArtworks,
} from "@/lib/gateway/clients/artwork.client";
import { getSimilarArtworks, RELATED_COUNT } from "@/lib/gateway/clients/recommendation.client";

interface ArtworkDetailPageProps {
  params: Promise<{ id: string }>;
}

// Catalog data is service-backed, so prerendering cannot enumerate params
// at build time (the old fixture fallback was removed in Phase 1 of
// MICROSERVICE_100_PLAN.md). Params are resolved per-request instead.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: ArtworkDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const artwork = await findArtwork(id, { pricing: "effective" });
  const visible = artwork && artwork.verificationStatus === "verified" ? artwork : null;
  return {
    title: visible ? visible.title : "Artwork",
    description: visible
      ? `${visible.title} by ${visible.artist}. ${visible.medium}.`
      : undefined,
  };
}

export default async function ArtworkDetailPage({
  params,
}: ArtworkDetailPageProps) {
  const { id } = await params;
  const artwork = await findArtwork(id, { pricing: "effective" });
  // Public detail is verified-only — a pending/rejected artwork's direct
  // URL must 404 the same as a nonexistent one, not just be missing from
  // the listing (the artist's own view goes through /artist/artworks/[id]/edit).
  if (!artwork || artwork.verificationStatus !== "verified") notFound();

  const artist = await findArtist(artwork.artistId);
  // Works of the same kind, ranked by the recommendation service; if it has none or is down, ask for works sharing a style.
  const similar = await getSimilarArtworks(artwork.id).then((result) => result.items, () => []);
  if (similar.length > 0) return <ArtworkDetailClient artwork={artwork} artist={artist} related={similar} />;
  // Asks only for available works that share a style (one more than needed, in case this artwork is among them), not the whole catalog.
  const related = (artwork.style.length === 0 ? [] : await listArtworks({ availability: "available", style: artwork.style, limit: RELATED_COUNT + 1 }).catch((error: unknown) => {
    if (error instanceof ServiceClientError && error.status >= 500) return [];
    throw error;
  })).filter((item) => item.id !== artwork.id).slice(0, RELATED_COUNT);

  return <ArtworkDetailClient artwork={artwork} artist={artist} related={related} />;
}
