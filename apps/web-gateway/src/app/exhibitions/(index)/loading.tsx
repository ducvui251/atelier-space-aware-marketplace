import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";

export default function ExhibitionsLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="py-12">
        <Skeleton className="h-12 w-64 max-w-full" />
        <Skeleton className="mt-3 h-6 w-full max-w-2xl" />
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface">
              <Skeleton className="aspect-[4/3] w-full rounded-none" />
              <div className="flex flex-col gap-1 p-5">
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="mt-1 h-4 w-24" />
                <Skeleton className="mt-2 h-4 w-full" />
                <Skeleton className="mt-3 h-9 w-36 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </PageContainer>
    </PageSkeleton>
  );
}
