"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ExternalLink,
  Frame,
  GalleryVerticalEnd,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  Package,
  Palette,
  SlidersHorizontal,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import type { AdminStats } from "@atelier/contracts";
import { cn } from "@/lib/utils";
import { WORDMARK } from "@/constants/nav";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { AdminNotificationsMenu } from "@/components/layout/AdminNotificationsMenu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type Badge = "pendingArtists" | "pendingArtworks" | "openComplaints";
type Item = { label: string; href: string; icon: LucideIcon; badge?: Badge };

const GROUPS: { title?: string; items: Item[] }[] = [
  { items: [{ label: "Overview", href: "/admin", icon: LayoutDashboard }] },
  {
    title: "Needs review",
    items: [
      { label: "Artists", href: "/admin/artists/pending", icon: UserCheck, badge: "pendingArtists" },
      { label: "Artworks", href: "/admin/artworks/pending", icon: Frame, badge: "pendingArtworks" },
      { label: "Complaints", href: "/admin/complaints", icon: MessageSquareWarning, badge: "openComplaints" },
    ],
  },
  {
    title: "Catalog",
    items: [
      { label: "All artists", href: "/admin/artists", icon: Palette },
      { label: "All artworks", href: "/admin/artworks", icon: Frame },
      { label: "Exhibitions", href: "/exhibitions/manage", icon: GalleryVerticalEnd },
    ],
  },
  { title: "Sales", items: [{ label: "Orders", href: "/admin/orders", icon: Package }] },
  { title: "System", items: [{ label: "Config", href: "/admin/config", icon: SlidersHorizontal }] },
];

/** Longest matching href wins, so /admin/artists/pending does not also light up /admin/artists. */
function activeHref(pathname: string) {
  const hrefs = GROUPS.flatMap((g) => g.items.map((i) => i.href));
  const matches = hrefs.filter((h) => pathname === h || (h !== "/admin" && pathname.startsWith(`${h}/`)));
  return matches.sort((a, b) => b.length - a.length)[0];
}

function SidebarBody({ stats, onNavigate }: { stats: AdminStats | null; onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, logout } = useAuth();
  const current = activeHref(pathname);
  const navRef = React.useRef<HTMLElement>(null);
  const [pos, setPos] = React.useState<{ y: number; h: number } | null>(null);
  const [animate, setAnimate] = React.useState(false);

  // The highlight is one element that slides to the active row (spatial continuity),
  // measured from the DOM so it follows any row height.
  React.useLayoutEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    setPos(el ? { y: el.offsetTop, h: el.offsetHeight } : null);
  }, [current]);
  // Skip the slide on first paint so it doesn't fly in from the top.
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-4 pt-6">
        <Link href="/admin" onClick={onNavigate} className="focus-ring block w-fit rounded-sm">
          <span className="font-serif-display text-2xl text-foreground">{WORDMARK}</span>
        </Link>
        <p className="mt-1 text-caption text-muted-foreground">Admin</p>
      </div>

      <nav ref={navRef} aria-label="Admin" className="relative flex-1 overflow-y-auto px-3 pb-4">
        <span
          aria-hidden
          className="pointer-events-none absolute left-3 right-3 top-0 rounded-md bg-surface shadow-xs"
          style={{
            height: pos?.h ?? 0,
            transform: `translateY(${pos?.y ?? 0}px)`,
            opacity: pos ? 1 : 0,
            transition: animate ? "transform 240ms cubic-bezier(0.77, 0, 0.175, 1), opacity 150ms ease-out" : "none",
          }}
        />
        {GROUPS.map((group, i) => (
          <div key={group.title ?? i} className={cn(i > 0 && "mt-6")}>
            {group.title ? <p className="px-3 pb-2 text-caption font-medium uppercase tracking-wider text-subdued">{group.title}</p> : null}
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ label, href, icon: Icon, badge }) => {
                const active = href === current;
                const count = badge && stats ? stats[badge] : 0;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "focus-ring relative flex h-10 items-center gap-3 rounded-md px-3 text-body-sm transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]",
                        active
                          ? "font-medium text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <Icon className={cn("size-[18px] shrink-0 transition-colors duration-150", active && "text-primary")} aria-hidden />
                      <span className="truncate">{label}</span>
                      {count > 0 ? (
                        <span
                          className="ml-auto min-w-6 rounded-full bg-primary px-1.5 py-0.5 text-center text-caption font-medium tabular-nums text-primary-foreground"
                          aria-label={`${count} waiting`}
                        >
                          {count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-body-sm font-medium text-accent-foreground" aria-hidden>
            {(currentUser?.fullName || currentUser?.email || "A").charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-body-sm font-medium text-foreground">{currentUser?.fullName || "Admin"}</p>
            <p className="truncate text-caption text-muted-foreground">{currentUser?.email}</p>
          </div>
        </div>
        <div className="mt-1 flex flex-col gap-0.5">
          <Link
            href="/"
            className="focus-ring flex h-10 items-center gap-3 rounded-md px-3 text-body-sm text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-muted hover:text-foreground active:scale-[0.98]"
          >
            <ExternalLink className="size-[18px]" aria-hidden />
            View storefront
          </Link>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className="focus-ring flex h-10 items-center gap-3 rounded-md px-3 text-left text-body-sm text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-destructive-soft hover:text-destructive-foreground active:scale-[0.98]"
          >
            <LogOut className="size-[18px]" aria-hidden />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { currentUser, ready } = useAuth();
  const isAdmin = currentUser?.role === "admin";
  const { data: stats, refresh } = useApiResource<AdminStats>(isAdmin ? "/api/admin/stats" : null);
  const pathname = usePathname();
  // Keep the "needs review" counts honest after the admin approves something and moves on.
  const firstPath = React.useRef(true);
  React.useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    if (isAdmin) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  const [open, setOpen] = React.useState(false);

  // Hold the sidebar's footprint while the session resolves so the page doesn't jump.
  if (!ready) {
    return (
      <div className="min-h-screen bg-background lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
        <aside className="hidden border-r border-border bg-surface-strong lg:block" />
      </div>
    );
  }

  // Signed out or not an admin: no sidebar, the page's own role gate explains why.
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background">
        <div className="container-page flex h-16 items-center">
          <Link href="/" className="focus-ring rounded-sm font-serif-display text-2xl text-foreground">{WORDMARK}</Link>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r border-border bg-surface-strong lg:block">
        <SidebarBody stats={stats} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border/70 bg-background/85 px-4 backdrop-blur-sm lg:justify-end lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  aria-label="Open admin menu"
                  className="focus-ring flex size-11 items-center justify-center rounded-md text-foreground transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-muted active:scale-[0.97]"
                >
                  <Menu className="size-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[280px] bg-surface-strong p-0">
                <SheetTitle className="sr-only">Admin menu</SheetTitle>
                <SidebarBody stats={stats} onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <span className="font-serif-display text-xl text-foreground">{WORDMARK}</span>
          </div>
          <AdminNotificationsMenu />
        </header>
        <div className="flex-1">{children}</div>
      </div>
    </div>
  );
}
