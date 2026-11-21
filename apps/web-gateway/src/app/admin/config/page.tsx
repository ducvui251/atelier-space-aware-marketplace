"use client";

import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import type { MusicTrack, PricingOverview } from "@atelier/contracts";
import * as React from "react";
import { AdminFitPage, AdminScroll } from "@/components/admin/AdminFit";
import { cn } from "@/lib/utils";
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

const TABS = [
  { id: "storefront", label: "Pricing & banner" },
  { id: "gallery", label: "Gallery & music" },
] as const;

function ConfigContent() {
  const { data, loading, error, refresh } = useApiResource<AdminConfig>("/api/admin/config");
  const [tab, setTab] = React.useState<(typeof TABS)[number]["id"]>("storefront");

  return (
    <>
      <AdminPageTitle>Config</AdminPageTitle>
      <p className="max-w-2xl shrink-0 text-body text-muted-foreground">Settings that change what buyers see. Every change is recorded.</p>
      <div role="tablist" aria-label="Settings" className="mt-4 flex shrink-0 gap-1 border-b border-border">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`config-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="config-panel"
            onClick={() => setTab(id)}
            className={cn("focus-ring -mb-px min-h-10 border-b-2 px-4 text-body-sm transition-colors", tab === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="mt-4 flex shrink-0 items-center justify-between gap-3 rounded-md border border-destructive bg-destructive-soft px-4 py-3 text-body-sm text-destructive-foreground">
          <span>Couldn&apos;t load settings: {error}</span>
          <Button size="sm" variant="outline" onClick={refresh}>Retry</Button>
        </div>
      ) : null}

      <AdminScroll className="mt-5">
      <div role="tabpanel" id="config-panel" aria-labelledby={`config-tab-${tab}`} className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
        {loading && !data ? (
          <>
            <Skeleton className="h-[420px] w-full rounded-lg" />
            <Skeleton className="h-[320px] w-full rounded-lg" />
          </>
        ) : data ? (
          <>
            {/* Remount after each save so the forms start from what the server now holds. */}
            {tab === "storefront" ? (
              <>
                <SaleConfigCard key={data.pricing.history[0]?.at ?? "initial"} overview={data.pricing} onSaved={refresh} />
                <BannerConfigCard key={`${data.banner.text}|${data.banner.enabled}`} banner={data.banner} suggestion={saleSuggestion(data.pricing)} onSaved={refresh} />
              </>
            ) : (
              <>
                <AiGalleryConfigCard />
                <MusicConfigCard key={`${data.music.homeTrackId}|${data.music.tracks.map((track) => track.id).join(",")}`} music={data.music} onSaved={refresh} />
              </>
            )}
          </>
        ) : null}
      </div>
      </AdminScroll>
    </>
  );
}

export default function AdminConfigPage() {
  return (
    <AdminFitPage>
      <RequireRole role="admin">
        <ConfigContent />
      </RequireRole>
    </AdminFitPage>
  );
}
