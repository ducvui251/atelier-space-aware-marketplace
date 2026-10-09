import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Grid } from "@/components/layout/Grid";
import { Skeleton } from "@/components/ui/skeleton";

export default function ArtistsLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="py-10">
        <Skeleton className="h-12 w-64 max-w-full" />
        <Skeleton className="mt-4 h-5 w-full max-w-xl" />
        <Skeleton className="mt-2 h-5 w-2/3 max-w-xl" />
        <Grid columns={3} className="mt-10">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-3">
              <Skeleton className="aspect-[4/5] w-full rounded-lg" />
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          ))}
        </Grid>
      </PageContainer>
    </PageSkeleton>
  );
}
