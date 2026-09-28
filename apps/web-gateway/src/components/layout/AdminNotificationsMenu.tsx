"use client";

import * as React from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { AlertTriangle, Bell, Package, ShieldQuestion } from "lucide-react";
import type { AdminStats } from "@atelier/contracts";
import { useApiResource } from "@/lib/client/hooks";

// There's no push/event feed behind pending-review counts — an artist
// re-editing a live artwork silently resets it to pending (see
// catalog-repository.ts's updatePersistedArtwork) with nothing to alert the
// admin. A short client poll is the smallest fix that still surfaces new
// work without the admin having to manually reload /admin.
const POLL_MS = 30_000;

export function AdminNotificationsMenu() {
  const { data, refresh } = useApiResource<AdminStats>("/api/admin/stats");

  React.useEffect(() => {
    const id = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const rows = [
    { label: "Artworks pending review", count: data?.pendingArtworks ?? 0, href: "/admin/artworks/pending", icon: Package },
    { label: "Artists pending review", count: data?.pendingArtists ?? 0, href: "/admin/artists/pending", icon: ShieldQuestion },
    { label: "Open complaints", count: data?.openComplaints ?? 0, href: "/admin/complaints", icon: AlertTriangle },
  ];
  const total = rows.reduce((sum, row) => sum + row.count, 0);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={total ? `Admin notifications, ${total} item${total === 1 ? "" : "s"} need review` : "Admin notifications"}
          className="focus-ring relative flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted"
        >
          <Bell className="size-5" />
          {total ? (
            <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold leading-none text-primary-foreground">
              {total > 9 ? "9+" : total}
            </span>
          ) : null}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-64 rounded-md border border-border bg-surface p-1.5 shadow-md"
        >
          <p className="px-2.5 py-2 text-body-sm font-medium text-foreground">Needs review</p>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          {total === 0 ? (
            <p className="px-2.5 py-3 text-caption text-muted-foreground">All caught up.</p>
          ) : (
            rows
              .filter((row) => row.count > 0)
              .map((row) => (
                <DropdownMenu.Item asChild key={row.label}>
                  <Link
                    href={row.href}
                    className="focus-ring flex items-center justify-between gap-3 rounded-sm px-2.5 py-2 text-body-sm text-foreground outline-none transition-colors hover:bg-muted"
                  >
                    <span className="flex items-center gap-2">
                      <row.icon className="size-4 text-muted-foreground" />
                      {row.label}
                    </span>
                    <span className="font-display font-medium">{row.count}</span>
                  </Link>
                </DropdownMenu.Item>
              ))
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
