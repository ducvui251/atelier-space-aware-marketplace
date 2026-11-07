"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { glassVars } from "@/lib/stage/stage-glass";
import { PortalContainerProvider } from "@/components/ui/portal-container";

/**
 * The work theme (flat-ink glass, see globals.css) and the portal scope for popups, with no navigation of its own: the
 * artist workspace wraps its sidebar around it (ArtistShell), and the full-screen exhibition editors use it bare.
 */
export function WorkSurface({ children, className }: { children: React.ReactNode; className?: string }) {
  const [root, setRoot] = React.useState<HTMLElement | null>(null);
  return (
    <div ref={setRoot} data-stage="work" style={glassVars() as React.CSSProperties} className={cn("min-h-screen bg-background text-foreground", className)}>
      <PortalContainerProvider container={root}>{children}</PortalContainerProvider>
    </div>
  );
}
