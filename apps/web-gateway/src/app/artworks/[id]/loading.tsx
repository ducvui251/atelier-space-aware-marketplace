import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";

export default function ArtworkDetailLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="py-8">
        <Skeleton className="h-5 w-36" />
        <div className="mt-8 grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <Skeleton className="aspect-[9/11] w-full rounded-xl" />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <Skeleton className="h-6 w-28 rounded-full" />
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
            <Skeleton className="mt-4 h-12 w-3/4" />
            <Skeleton className="mt-2 h-5 w-40" />
            <div className="mt-5 flex items-baseline gap-3">
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <div className="mt-6 grid grid-cols-2 gap-y-3 border-y border-border py-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i}>
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="mt-1.5 h-4 w-28" />
                </div>
              ))}
            </div>
            <Skeleton className="mt-6 h-5 w-full" />
            <Skeleton className="mt-2 h-5 w-5/6" />
            <div className="mt-8 flex flex-col gap-3">
              <Skeleton className="h-12 w-full rounded-full" />
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-11 rounded-full" />
                <Skeleton className="h-11 rounded-full" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-11 rounded-full" />
                <Skeleton className="h-11 rounded-full" />
              </div>
            </div>
          </div>
        </div>
      </PageContainer>
    </PageSkeleton>
  );
}
