import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Section } from "@/components/layout/Section";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtworkGridSkeleton } from "@/components/artwork/ArtworkGrid";

export default function ArtistProfileLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="py-10">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <Skeleton className="aspect-[4/5] w-full rounded-xl" />
          <div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-12 w-2/3" />
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
            <Skeleton className="mt-3 h-5 w-56" />
            <Skeleton className="mt-4 h-11 w-32 rounded-full" />
            <Skeleton className="mt-6 h-6 w-full" />
            <Skeleton className="mt-2 h-6 w-5/6" />
            <Skeleton className="mt-2 h-6 w-2/3" />
            <Skeleton className="mt-8 h-9 w-28" />
            <Skeleton className="mt-3 h-5 w-full" />
            <Skeleton className="mt-2 h-5 w-4/5" />
          </div>
        </div>
      </PageContainer>
      <Section spacing="generous">
        <PageContainer>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-3 h-10 w-80 max-w-full" />
          <div className="mt-10">
            <ArtworkGridSkeleton count={3} />
          </div>
        </PageContainer>
      </Section>
    </PageSkeleton>
  );
}
