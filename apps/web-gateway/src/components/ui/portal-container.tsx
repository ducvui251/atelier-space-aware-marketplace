"use client";

import * as React from "react";

const PortalContainerContext = React.createContext<HTMLElement | undefined>(undefined);

/**
 * Where Radix popups (dropdowns, menus, dialogs, sheets) mount. Left alone they land in document.body, outside any
 * data-stage scope, so they would paint on the paper tokens; the artist workspace passes its own element so they
 * inherit its dark glass. `container` is null until the element mounts (popups only open after that).
 */
export function PortalContainerProvider({ container, children }: { container: HTMLElement | null; children: React.ReactNode }) {
  return <PortalContainerContext.Provider value={container ?? undefined}>{children}</PortalContainerContext.Provider>;
}

/** undefined means the default (document.body), so pages outside the workspace behave exactly as before. */
export function usePortalContainer(): HTMLElement | undefined {
  return React.useContext(PortalContainerContext);
}
