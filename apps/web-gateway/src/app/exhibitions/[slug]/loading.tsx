import { PageSkeleton } from "@/components/ui/page-skeleton";
import { PageContainer } from "@/components/layout/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";
import { EntryGate } from "@/components/exhibitions/EntryThreshold";

// While a walk-in is under way the entry picture is the loading screen, so this skeleton (a page the visitor is not going to see) stays out of the way.
export default function ExhibitionLandingLoading() {
  return (
    <EntryGate>
      <PageSkeleton>
        <PageContainer className="py-10">
          <div className="grid gap-8 md:grid-cols-2 md:items-center">
            <div>
              <Skeleton className="h-4 w-40" />
              <Skeleton className="mt-2 h-12 w-3/4" />
              <Skeleton className="mt-3 h-5 w-full max-w-xl" />
              <Skeleton className="mt-2 h-5 w-2/3 max-w-xl" />
              <Skeleton className="mt-4 h-4 w-24" />
              <Skeleton className="mt-6 h-12 w-48 rounded-full" />
            </div>
            <Skeleton className="aspect-[4/3] w-full rounded-lg" />
          </div>
        </PageContainer>
      </PageSkeleton>
    </EntryGate>
  );
}
