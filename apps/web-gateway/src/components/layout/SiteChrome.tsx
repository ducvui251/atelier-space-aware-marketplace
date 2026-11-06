"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { BackgroundMusic } from "@/components/layout/BackgroundMusic";
import { SiteBanner } from "@/components/layout/SiteBanner";
import { GlassBackdrop } from "@/components/stage/GlassBackdrop";
import { Stage } from "@/components/stage/Stage";
import { StageMain } from "@/components/stage/StageMain";
import { glassVars } from "@/lib/stage/stage-glass";
import { glassPageBackdrop, isGlassLanding, roomIndexForPath } from "@/lib/stage/stage-rooms";
import { serverStageMode, stageStore } from "@/lib/stage/stage-store";

/** Storefront header/footer everywhere except /admin and /artist, which ship their own shells. */
export function SiteChrome({ header, footer, children }: { header: React.ReactNode; footer: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname();
  const mode = useSyncExternalStore(stageStore.subscribe, stageStore.get, serverStageMode);
  if (pathname.startsWith("/exhibitions/contribute/")) return <>{children}</>;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return <>{children}</>;
  if (pathname === "/artist" || pathname.startsWith("/artist/")) return <>{children}</>; // the artist workspace ships its own shell (ArtistShell)
  if (pathname === "/exhibitions/manage" || pathname.startsWith("/exhibitions/manage/") || pathname === "/exhibitions/invitations") return <>{children}</>; // so do the artist's exhibition pages (their layouts)
  const isStage = roomIndexForPath(pathname) !== null;
  const landing = isGlassLanding(pathname); // an exhibition page: glass theme on its own photo, no hero and no walk
  const backdrop = glassPageBackdrop(pathname); // a detail/cart/login page: glass theme on its group's photo, no hero and no walk
  return (
    <div className="flex min-h-screen flex-col" data-stage={landing || backdrop ? "sheet" : isStage ? mode : "off"} style={glassVars() as React.CSSProperties}>
      <Stage />
      <BackgroundMusic />
      {backdrop && <GlassBackdrop key={backdrop} photo={backdrop} />}
      {header}
      <SiteBanner />
      <StageMain>{children}</StageMain>
      {/* opaque paper off-stage; on a live stage the tokens turn it into glass over the photo (globals.css) */}
      <div className={`relative z-10 flow-root bg-background${isStage || landing || backdrop ? " stage-footer" : ""}`}>{footer}</div>
    </div>
  );
}
