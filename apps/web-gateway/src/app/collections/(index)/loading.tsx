import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Grid } from "@/components/layout/Grid";
import { Skeleton } from "@/components/ui/skeleton";

export default function CollectionsLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="py-10">
        <Skeleton className="h-12 w-72 max-w-full" />
        <Skeleton className="mt-4 h-5 w-full max-w-xl" />
        <Grid columns={4} className="mt-10">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-3">
              <Skeleton className="aspect-[4/5] w-full rounded-lg" />
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </Grid>
      </PageContainer>
    </PageSkeleton>
  );
}
