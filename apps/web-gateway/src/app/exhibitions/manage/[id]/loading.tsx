import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";

export default function ExhibitionWorkspaceLoading() {
  return (
    <PageSkeleton>
      <PageContainer className="max-w-none px-4 py-4 sm:px-6">
        <div className="grid gap-4">
          <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
            <Skeleton className="h-7 w-80 max-w-full" />
            <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
          </div>
          <Skeleton className="h-[70vh] min-h-[480px] w-full rounded-lg" />
        </div>
      </PageContainer>
    </PageSkeleton>
  );
}
