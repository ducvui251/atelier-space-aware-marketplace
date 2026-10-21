import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Section } from "@/components/layout/Section";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtworkGridSkeleton } from "@/components/artwork/ArtworkGrid";
import { CARD_SIZE, DISCOVER_GRID, DISCOVER_SECTION } from "@/components/home/carousel";
import { cn } from "@/lib/utils";

export default function HomeLoading() {
  return (
    <PageSkeleton>
      {/* Hero */}
      <section className="container-page pt-8 md:pt-14">
        <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <div className="max-w-2xl">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="mt-5 h-14 w-full max-w-lg" />
            <Skeleton className="mt-3 h-14 w-2/3" />
            <Skeleton className="mt-6 h-5 w-full max-w-xl" />
            <Skeleton className="mt-2 h-5 w-3/4 max-w-xl" />
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Skeleton className="h-12 w-44 rounded-full" />
              <Skeleton className="h-12 w-44 rounded-full" />
            </div>
          </div>
          <Skeleton className="aspect-[4/5] w-full rounded-xl sm:aspect-[5/6]" />
        </div>
      </section>

      {/* Top viewed: the same two-column shape as the page (text left, the big card right) */}
      <Section spacing="compact" className={DISCOVER_SECTION}>
        <PageContainer>
          <div className={cn("grid gap-10", DISCOVER_GRID)}>
            <div>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-5 h-14 w-96 max-w-full" />
              <Skeleton className="mt-3 h-14 w-72 max-w-full" />
              <Skeleton className="mt-5 h-5 w-80 max-w-full" />
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Skeleton className="h-12 w-48 rounded-full" />
                <Skeleton className="h-12 w-48 rounded-full" />
              </div>
            </div>
            <Skeleton className={cn("w-full rounded-lg", CARD_SIZE)} />
          </div>
        </PageContainer>
      </Section>

      {/* Featured artworks */}
      <Section spacing="generous">
        <PageContainer>
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-3 h-10 w-72 max-w-full" />
          <Skeleton className="mt-3 h-5 w-96 max-w-full" />
          <div className="mt-10">
            <ArtworkGridSkeleton count={3} />
          </div>
        </PageContainer>
      </Section>

      {/* Browse by mood */}
      <Section spacing="compact">
        <PageContainer>
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-3 h-10 w-64 max-w-full" />
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/5] w-full rounded-lg" />
            ))}
          </div>
        </PageContainer>
      </Section>
    </PageSkeleton>
  );
}
