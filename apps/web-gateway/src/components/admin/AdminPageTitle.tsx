"use client";

import * as React from "react";
import { createPortal } from "react-dom";

/**
 * The header's title slot for the admin and artist workspaces: the shell mounts the element and provides it here, and each page
 * renders its `<h1>` through AdminPageTitle so the title sits in the sticky header, level with the sidebar's wordmark, instead of
 * using up a row of the page. `undefined` means there is no shell (a page shared with the storefront, or a signed-out visitor): the
 * title stays inline in the page, in `inlineClassName` when given; `null` means the slot has not mounted yet, so nothing renders
 * for that first frame.
 */
export const AdminTitleSlot = React.createContext<HTMLElement | null | undefined>(undefined);

export function AdminPageTitle({ children, badge, inlineClassName }: { children: React.ReactNode; badge?: React.ReactNode; inlineClassName?: string }) {
  const slot = React.useContext(AdminTitleSlot);
  if (slot === undefined && inlineClassName) return <h1 className={inlineClassName}>{children}</h1>;
  const title = (
    <div className="flex min-w-0 items-center gap-3">
      <h1 className="truncate font-display text-h3 text-foreground">{children}</h1>
      {badge}
    </div>
  );
  if (slot === undefined) return <div className="mb-4">{title}</div>;
  return slot ? createPortal(title, slot) : null;
}
