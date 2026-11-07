"use client";

import * as React from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { AlertTriangle, Bell, CheckCheck, CheckCircle2, ImageIcon, Package, UserPlus } from "lucide-react";
import type { AdminNotification } from "@atelier/contracts";
import { useApiResource } from "@/lib/client/hooks";
import { usePortalContainer } from "@/components/ui/portal-container";
import { apiFetch } from "@/lib/client/api";
import { formatRelativeTime } from "@/lib/utils";
import { cn } from "@/lib/utils";

// There's no push/event feed behind pending-review counts — an artist
// re-editing a live artwork silently resets it to pending (see
// catalog-repository.ts's updatePersistedArtwork) with nothing to alert the
// admin. A short client poll is the smallest fix that still surfaces new
// work without the admin having to manually reload /admin.
const POLL_MS = 30_000;

const TYPE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  ArtworkPublished: Package,
  ArtworkResubmitted: Package,
  ComplaintOpened: AlertTriangle,
  new_follower: UserPlus,
  new_artwork: ImageIcon,
  complaint_resolved: CheckCircle2,
};

function NotificationIcon({ type }: { type: string }) {
  const Icon = TYPE_ICON[type] ?? Bell;
  const tone =
    type === "ComplaintOpened"
      ? "bg-destructive-soft text-destructive-foreground"
      : type === "complaint_resolved"
        ? "bg-success-soft text-success-foreground"
        : type === "new_follower" || type === "new_artwork"
        ? "bg-accent-soft text-accent-foreground"
        : "bg-warning-soft text-warning-foreground";
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", tone)}>
      <Icon className="size-4" />
    </span>
  );
}

function NotificationRow({ item, onOpen, fallbackLink }: { item: AdminNotification; onOpen: (item: AdminNotification) => void; fallbackLink: string }) {
  const unread = !item.readAt;
  return (
    <DropdownMenu.Item asChild onSelect={() => onOpen(item)}>
      <Link
        href={item.link ?? fallbackLink}
        className="focus-ring flex items-start gap-3 rounded-sm px-2.5 py-2.5 outline-none transition-colors hover:bg-muted"
      >
        <NotificationIcon type={item.type} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-sm font-medium text-foreground">{item.title}</span>
          {item.body ? <span className={cn("block text-caption text-muted-foreground", item.type === "exhibition_artwork_removed" ? "whitespace-normal" : "truncate")}>{item.body}</span> : null}
          <span className="mt-0.5 block text-caption text-muted-foreground">{formatRelativeTime(item.createdAt)}</span>
        </span>
        {unread ? <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden /> : null}
      </Link>
    </DropdownMenu.Item>
  );
}

/**
 * The header bell. Admins read /api/admin/notifications; artists and
 * customers read /api/notifications (follow activity) — same shape, same UI.
 */
export function AdminNotificationsMenu({ basePath = "/api/admin/notifications", fallbackLink = "/admin" }: { basePath?: string; fallbackLink?: string } = {}) {
  const { data, refresh } = useApiResource<{ items: AdminNotification[] }>(basePath);
  const [items, setItems] = React.useState<AdminNotification[]>([]);

  React.useEffect(() => {
    if (data) setItems(data.items);
  }, [data]);

  React.useEffect(() => {
    const id = window.setInterval(refresh, POLL_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const unreadItems = items.filter((item) => !item.readAt);
  const readItems = items.filter((item) => item.readAt);
  const unreadCount = unreadItems.length;

  function markReadLocally(id: string) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, readAt: new Date().toISOString() } : item)));
  }

  function handleOpen(item: AdminNotification) {
    if (!item.readAt) {
      markReadLocally(item.id);
      apiFetch(`${basePath}/${encodeURIComponent(item.id)}/read`, { method: "POST" }).catch(() => undefined);
    }
  }

  function handleMarkAllRead() {
    setItems((current) => current.map((item) => (item.readAt ? item : { ...item, readAt: new Date().toISOString() })));
    apiFetch(`${basePath}/read-all`, { method: "POST" }).catch(() => undefined);
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
          className="focus-ring relative flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted"
        >
          <Bell className="size-5" />
          {unreadCount ? (
            <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold leading-none text-primary-foreground">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : null}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={usePortalContainer()}>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 max-h-[26rem] w-80 origin-[var(--radix-dropdown-menu-content-transform-origin)] overflow-y-auto rounded-md border border-border bg-surface p-1.5 shadow-md duration-150 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
        >
          <div className="flex items-center justify-between px-2.5 py-2">
            <p className="text-body-sm font-medium text-foreground">Notifications</p>
            {unreadCount ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="focus-ring flex items-center gap-1 rounded-sm text-caption text-muted-foreground transition-colors hover:text-foreground"
              >
                <CheckCheck className="size-3.5" />
                Mark all read
              </button>
            ) : null}
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />

          {items.length === 0 ? (
            <p className="px-2.5 py-6 text-center text-caption text-muted-foreground">All caught up.</p>
          ) : (
            <>
              {unreadItems.length > 0 ? (
                <>
                  <p className="px-2.5 py-1.5 text-caption font-medium uppercase tracking-wide text-muted-foreground">New</p>
                  {unreadItems.map((item) => (
                    <NotificationRow key={item.id} item={item} onOpen={handleOpen} fallbackLink={fallbackLink} />
                  ))}
                </>
              ) : null}
              {readItems.length > 0 ? (
                <>
                  <p className="px-2.5 py-1.5 text-caption font-medium uppercase tracking-wide text-muted-foreground">Earlier</p>
                  {readItems.map((item) => (
                    <NotificationRow key={item.id} item={item} onOpen={handleOpen} fallbackLink={fallbackLink} />
                  ))}
                </>
              ) : null}
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
