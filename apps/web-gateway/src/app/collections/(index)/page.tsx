import type { Metadata } from "next";
import { ImageOff } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Grid } from "@/components/layout/Grid";
import { CollectionCard } from "@/components/collection/CollectionCard";
import { EmptyState } from "@/components/ui/empty-state";
import { listCollections } from "@/lib/gateway/clients/catalog.client";
import type { Collection } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collections",
  description: "Hand-picked groupings of artworks by a small editorial team.",
};

export default async function CollectionsPage() {
  const collections = await listCollections().catch(() => [] as Collection[]);

  return (
    <PageContainer className="py-10">
      <h1 className="font-display text-h1 text-foreground">Curated collections</h1>
      <p className="mt-3 max-w-2xl text-body text-muted-foreground">
        Hand-picked groupings by a small editorial team. Open one to see its works.
      </p>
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
  );
}
