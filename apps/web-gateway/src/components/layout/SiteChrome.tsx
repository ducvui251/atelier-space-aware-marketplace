"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { SiteBanner } from "@/components/layout/SiteBanner";
import { Stage } from "@/components/stage/Stage";
import { StageMain } from "@/components/stage/StageMain";
import { roomIndexForPath } from "@/lib/stage/stage-rooms";
import { serverStageMode, stageStore } from "@/lib/stage/stage-store";

/** Storefront header/footer everywhere except /admin, which ships its own shell. */
export function SiteChrome({ header, footer, children }: { header: React.ReactNode; footer: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  const mode = useSyncExternalStore(stageStore.subscribe, stageStore.get, serverStageMode);
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return <>{children}</>;
  return (
    <div className="flex min-h-screen flex-col" data-stage={roomIndexForPath(pathname) === null ? "off" : mode}>
      <Stage />
      <SiteBanner />
      {header}
      <StageMain>{children}</StageMain>
      {/* opaque so the fixed photo never shows through the footer or its top margin */}
      <div className="relative z-10 flow-root bg-background">{footer}</div>
    </div>
  );
}
