"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import type { MusicTrack, PricingOverview } from "@atelier/contracts";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { SaleConfigCard } from "@/components/admin/SaleConfigCard";
import { BannerConfigCard } from "@/components/admin/BannerConfigCard";
import { MusicConfigCard } from "@/components/admin/MusicConfigCard";
import { AiGalleryConfigCard } from "@/components/admin/AiGalleryConfigCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useApiResource } from "@/lib/client/hooks";

/** One-line text for the live or scheduled sale, offered to the announcement bar so the two never disagree. */
function saleSuggestion({ settings, status }: PricingOverview): string | undefined {
  if (status === "off" || !settings.endsAt) return undefined;
  const until = new Date(settings.endsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${settings.discountPercent}% off every artwork until ${until}`;
}

type AdminConfig = { pricing: PricingOverview; banner: { text: string; enabled: boolean }; music: { homeTrackId: string | null; tracks: MusicTrack[] } };

function ConfigContent() {
  const { data, loading, error, refresh } = useApiResource<AdminConfig>("/api/admin/config");

  return (
    <>
      <AdminPageTitle>Config</AdminPageTitle>
      <p className="max-w-2xl text-body text-muted-foreground">Settings that change what buyers see. Every change is recorded.</p>

      {error ? (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load settings: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>Retry</Button>
        </div>
      ) : null}

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
        {loading && !data ? (
          <>
            <Skeleton className="h-[420px] w-full rounded-lg" />
            <Skeleton className="h-[320px] w-full rounded-lg" />
          </>
        ) : data ? (
          <>
            {/* Remount after each save so the forms start from what the server now holds. */}
            <SaleConfigCard key={data.pricing.history[0]?.at ?? "initial"} overview={data.pricing} onSaved={refresh} />
            <BannerConfigCard key={`${data.banner.text}|${data.banner.enabled}`} banner={data.banner} suggestion={saleSuggestion(data.pricing)} onSaved={refresh} />
            <AiGalleryConfigCard />
            <MusicConfigCard key={`${data.music.homeTrackId}|${data.music.tracks.map((track) => track.id).join(",")}`} music={data.music} onSaved={refresh} />
          </>
        ) : null}
      </div>
    </>
  );
}

export default function AdminConfigPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="admin">
        <ConfigContent />
      </RequireRole>
    </PageContainer>
  );
}
