import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";

export default function ManageExhibitionsLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <Skeleton className="h-10 w-64 max-w-full" />
          <Skeleton className="h-11 w-44 rounded-full" />
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {[0, 1].map((key) => (
            <div key={key} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-6 w-2/3" />
                  <Skeleton className="mt-2 h-4 w-1/2" />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-9 w-40 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </PageContainer>
    </PageSkeleton>
  );
}
