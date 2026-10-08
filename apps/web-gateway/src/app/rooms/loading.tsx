import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";

export default function RoomsLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="py-10">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div>
            <Skeleton className="h-12 w-96 max-w-full" />
            <Skeleton className="mt-3 h-5 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-11 w-60 shrink-0 rounded-full" />
        </div>
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          <Skeleton className="aspect-[4/3] w-full rounded-xl md:aspect-[16/10]" />
          <div className="flex flex-col gap-6">
            <Skeleton className="h-64 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-20 w-full rounded-lg" />
            <Skeleton className="h-11 w-full rounded-full" />
          </div>
        </div>
      </PageContainer>
    </PageSkeleton>
  );
}
