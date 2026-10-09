import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";
import { Grid } from "@/components/layout/Grid";

export default function CollectionDetailLoading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-[38vh] min-h-[280px] w-full rounded-none" />
      <PageContainer className="py-10">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="mt-6 h-12 w-80 max-w-full" />
        <Skeleton className="mt-3 h-5 w-full max-w-2xl" />
        <Skeleton className="mt-2 h-4 w-48" />
        <Grid columns={4} className="mt-10">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-3">
              <Skeleton className="aspect-[9/11] w-full rounded-lg" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          ))}
        </Grid>
      </PageContainer>
    </PageSkeleton>
  );
}
