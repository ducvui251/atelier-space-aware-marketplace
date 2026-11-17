"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { glassVars } from "@/lib/stage/stage-glass";
import { PortalContainerProvider } from "@/components/ui/portal-container";

/**
 * The work theme (flat-ink glass, see globals.css) and the portal scope for popups, with no navigation of its own: the
 * artist workspace wraps its sidebar around it (ArtistShell), and the full-screen exhibition editors use it bare.
 * `theme="light"` (the admin's switch) drops the work theme, so everything inside paints on the paper tokens again;
 * popups still mount inside this element, so they follow whichever theme is on.
 */
export function WorkSurface({ children, className, theme = "dark" }: { children: React.ReactNode; className?: string; theme?: "dark" | "light" }) {
  const [root, setRoot] = React.useState<HTMLElement | null>(null);
  const dark = theme === "dark";
  return (
    <div
      ref={setRoot}
      data-stage={dark ? "work" : undefined}
      style={dark ? (glassVars() as React.CSSProperties) : undefined}
      className={cn("min-h-screen bg-background text-foreground", className)}
    >
      <PortalContainerProvider container={root}>{children}</PortalContainerProvider>
    </div>
  );
}
