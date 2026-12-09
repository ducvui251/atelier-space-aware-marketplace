import type { Metadata } from "next";
import type { Exhibition } from "@atelier/contracts";
import { PageContainer } from "@/components/layout/PageContainer";
import { ExhibitionCard } from "@/components/exhibitions/ExhibitionCard";
import { sectionExhibitions, type ExhibitionSections } from "@/lib/exhibition-sections";
import { PagedExhibitionGrid } from "@/components/exhibitions/PagedExhibitionGrid";
import { ExhibitionCategories } from "@/components/exhibitions/ExhibitionCategories";
import { findArtwork } from "@/lib/gateway/clients/artwork.client";
import { listPublishedExhibitions } from "@/lib/gateway/clients/exhibition.client";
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
    exhibitions = await listPublishedExhibitions();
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
  const previewUrlOf = new Map(exhibitions.map((exhibition, index) => [exhibition.id, previewImageUrls[index]]));
  const sections = sectionExhibitions(exhibitions);
  const regularCount = sections.regular.curated.length + sections.regular.group.length;
  const aiCount = sections.ai.curated.length + sections.ai.group.length;

  /** One tab: a headed section per kind of room that has any, or the empty message when neither does. */
  function panelFor({ curated, group }: ExhibitionSections<Exhibition>, empty: string) {
    const parts = [{ id: "curated", title: "Curated Exhibitions", items: curated }, { id: "group", title: "Group Exhibitions", items: group }].filter((part) => part.items.length);
    if (!parts.length) return <p className="rounded-lg border border-border bg-surface p-6 text-muted-foreground">{empty}</p>;
    return (
      <div className="grid gap-10">
        {parts.map((part) => (
          <section key={part.id} aria-labelledby={`${part.id}-heading`}>
            <h3 id={`${part.id}-heading`} className="mb-4 font-display text-h3 text-foreground">{part.title}</h3>
            <PagedExhibitionGrid
              label={`${part.title} pages`}
              cards={part.items.map((exhibition, index) => <ExhibitionCard key={exhibition.id} exhibition={exhibition} previewImageUrl={previewUrlOf.get(exhibition.id) ?? ""} priority={index < 3} />)}
            />
          </section>
        ))}
      </div>
    );
  }

  return (
    <PageContainer className="py-12">
      <section aria-labelledby="exhibitions-title">
        <h1 id="exhibitions-title" className="font-display text-h1 text-foreground">
          Exhibitions
        </h1>
      </section>

      <div className="mt-8">
        <ExhibitionCategories
          categories={[
            { id: "exhibitions", label: "Exhibitions", count: regularCount, panel: panelFor(sections.regular, "Exhibitions will appear here when they are published.") },
            { id: "ai-exhibitions", label: "AI Exhibitions", count: aiCount, panel: panelFor(sections.ai, "AI exhibitions will appear here when they are published.") },
          ]}
        />
      </div>
    </PageContainer>
  );
}
