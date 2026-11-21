import { isGroupExhibition } from "@atelier/contracts";
import type { Metadata } from "next";
import { getExhibitionAudience } from "@/lib/server/exhibition-access";
import type { Exhibition } from "@atelier/contracts";
import { PageContainer } from "@/components/layout/PageContainer";
import { ExhibitionCard } from "@/components/exhibitions/ExhibitionCard";
import { ExhibitionCategories } from "@/components/exhibitions/ExhibitionCategories";
import { findArtwork } from "@/lib/gateway/clients/artwork.client";
import { listArtistOpenExhibitions, listPublishedExhibitions } from "@/lib/gateway/clients/exhibition.client";
import { displayableImageUrl } from "@/lib/image-hosts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Exhibitions",
  description: "Explore virtual exhibitions curated by Atelier artists.",
};

async function getPreviewImageUrl(exhibition: Exhibition): Promise<string> {
  if (!exhibition.previewArtworkId) return "";

  try {
    const artwork = await findArtwork(exhibition.previewArtworkId);
    return displayableImageUrl(artwork?.imageUrl);
  } catch {
    return "";
  }
}

export default async function ExhibitionsPage() {
  let exhibitions: Exhibition[];

  try {
    const audience = await getExhibitionAudience();
    exhibitions = await listPublishedExhibitions();
    if (audience !== "public") exhibitions.push(...await listArtistOpenExhibitions());
  } catch {
    return (
      <PageContainer className="py-12">
        <section aria-labelledby="exhibitions-title" className="max-w-2xl">
          <h1 id="exhibitions-title" className="font-display text-h1 text-foreground">
            Exhibitions
          </h1>
          <p role="status" className="mt-4 text-body text-muted-foreground">
            Exhibitions are temporarily unavailable. Please try again in a moment.
          </p>
        </section>
      </PageContainer>
    );
  }

  const previewImageUrls = await Promise.all(exhibitions.map(getPreviewImageUrl));

  return (
    <PageContainer className="py-12">
      <section aria-labelledby="exhibitions-title">
        <h1 id="exhibitions-title" className="font-display text-h1 text-foreground">
          Exhibitions
        </h1>
        <p className="mt-3 max-w-2xl text-body-lg text-muted-foreground">
          Explore curated galleries or join a group exhibition with your own artwork.
        </p>
      </section>

      <div className="mt-8">
        <ExhibitionCategories
          categories={([
            { id: "curated-exhibitions", group: false, title: "Curated Exhibitions", description: "Collections selected and arranged by artists and Atelier.", empty: "Curated exhibitions will appear here when published." },
            { id: "group-exhibitions", group: true, title: "Group Exhibitions", description: "Shared galleries now open for everyone to explore.", empty: "Group exhibitions will appear here when they open to everyone." },
            ...(exhibitions.some(exhibition => exhibition.status === "artists") ? [{ id: "open-for-artists", group: true, title: "Open for Artists", description: "Artist-only previews accepting verified artworks. These galleries are not yet open to the public.", empty: "No exhibitions are accepting contributions." }] : []),
          ]).map(category => {
            const items = exhibitions.map((exhibition, index) => ({ exhibition, previewImageUrl: previewImageUrls[index] })).filter(({ exhibition }) => isGroupExhibition(exhibition.type) === category.group && exhibition.status === (category.id === "open-for-artists" ? "artists" : "published"));
            return {
              id: category.id,
              label: category.title,
              count: items.length,
              panel: items.length
                ? <div data-reveal-stagger="" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{items.map(({ exhibition, previewImageUrl }, index) => <ExhibitionCard key={exhibition.id} exhibition={exhibition} previewImageUrl={previewImageUrl} priority={index < 3} />)}</div>
                : <p className="rounded-lg border border-border bg-surface p-6 text-muted-foreground">{category.empty}</p>,
            };
          })}
        />
      </div>
    </PageContainer>
  );
}
