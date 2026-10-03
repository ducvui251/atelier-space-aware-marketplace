import type { Metadata } from "next";
import { Suspense } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { RoomPlaceholder } from "@/components/room/RoomPlaceholder";
import { DualViewToggle } from "@/components/discovery/DualViewToggle";
import { findArtwork, searchCatalogArtworks } from "@/lib/gateway/clients/artwork.client";
import { listRooms } from "@/lib/gateway/clients/room-preview.client";
import type { Artwork, RoomPreset } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "View in a Room",
  description: "Preview an artwork against a room template and adjust its scale.",
};

export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ artwork?: string }> }) {
  const { artwork: queryArtworkId } = await searchParams;
  // Only a starter page of artworks (plus the one linked via ?artwork=) goes to the browser;
  // the rest is reached through the search box. Shipping the whole 4,600-work catalogue made this page slow.
  const [starter, linked, rooms] = await Promise.all([
    searchCatalogArtworks({ availability: "available", limit: 12 }).then((r) => r.items).catch(() => [] as Artwork[]),
    queryArtworkId ? findArtwork(queryArtworkId).catch(() => null) : Promise.resolve(null),
    listRooms().catch(() => [] as RoomPreset[]),
  ]);
  const available = [
    ...(linked && linked.availability === "available" ? [linked] : []),
    ...starter.filter((artwork) => artwork.id !== linked?.id),
  ];

  return (
    <PageContainer className="py-10">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="font-display text-h1 text-foreground">
            See it against your walls.
          </h1>
          <p className="mt-3 max-w-2xl text-body text-muted-foreground">
            Choose a room, pick an artwork, and adjust the scale to visualize it before you buy.
          </p>
        </div>
        <DualViewToggle className="shrink-0" />
      </div>

      <Suspense fallback={null}>
        <RoomPlaceholder artworks={available} rooms={rooms} />
      </Suspense>
    </PageContainer>
  );
}
