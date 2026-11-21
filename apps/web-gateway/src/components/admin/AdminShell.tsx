"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, ExternalLink, LogOut, Menu } from "lucide-react";
import type { AdminStats } from "@atelier/contracts";
import { cn } from "@/lib/utils";
import { WORDMARK } from "@/constants/nav";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { AdminNotificationsMenu } from "@/components/layout/AdminNotificationsMenu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { WorkSurface } from "@/components/artist/WorkSurface";
import { ThemeSwitch, useWorkTheme } from "@/components/artist/WorkTheme";
import type { AdminTheme } from "@/lib/admin-theme";
import { ADMIN_NAV_GROUPS, activeNavHref } from "./admin-nav";
import { AdminTitleSlot } from "./AdminPageTitle";

function SidebarBody({ stats, theme, onToggleTheme, onNavigate }: { stats: AdminStats | null; theme: AdminTheme; onToggleTheme: () => void; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { currentUser, logout } = useAuth();
  const role = useSearchParams().get("role");
  const current = activeNavHref(pathname, role);
  // Dropdown rows (Users > Customers / Artists) start open on their own pages and toggle freely.
  const [open, setOpen] = React.useState<string[]>(() => ADMIN_NAV_GROUPS.flatMap((g) => g.items).filter((i) => i.children && pathname.startsWith(i.href)).map((i) => i.href));
  React.useEffect(() => {
    const own = ADMIN_NAV_GROUPS.flatMap((g) => g.items).filter((i) => i.children && pathname.startsWith(i.href)).map((i) => i.href);
    setOpen((cur) => [...new Set([...cur, ...own])]);
  }, [pathname]);
  const navRef = React.useRef<HTMLElement>(null);
  const [pos, setPos] = React.useState<{ y: number; h: number } | null>(null);
  const [animate, setAnimate] = React.useState(false);

  // The highlight is one element that slides to the active row (spatial continuity),
  // measured from the DOM so it follows any row height.
  React.useLayoutEffect(() => {
    const measure = () => {
      const el = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
      const next = el && el.offsetHeight > 0 ? { y: el.offsetTop, h: el.offsetHeight } : null;
      // keep the same object when nothing moved, so a stream of resize events does not re-render
      setPos((prev) => (prev && next && prev.y === next.y && prev.h === next.h ? prev : next));
    };
    measure();
    // the sidebar is display:none below lg (size 0), so measure again when the window grows into it
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [current, open]);
  // Skip the slide on first paint so it doesn't fly in from the top.
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className="flex h-full flex-col">
      {/* Same height as the page header beside it (h-16), so the two bottom borders run level. */}
      <div className="mb-4 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
        <div>
          <Link href="/admin" onClick={onNavigate} className="focus-ring block w-fit rounded-sm">
            <span className="font-serif-display text-2xl leading-none text-foreground">{WORDMARK}</span>
          </Link>
          <p className="mt-1 text-caption leading-none text-muted-foreground">Admin</p>
        </div>
        <ThemeSwitch theme={theme} onToggle={onToggleTheme} />
      </div>

      <nav ref={navRef} aria-label="Admin" className="relative flex-1 overflow-y-auto px-3 pb-4">
        <span
          aria-hidden
          className="pointer-events-none absolute left-3 right-3 top-0 rounded-md bg-muted"
          style={{
            height: pos?.h ?? 0,
            transform: `translateY(${pos?.y ?? 0}px)`,
            opacity: pos ? 1 : 0,
            transition: animate ? "transform 240ms cubic-bezier(0.77, 0, 0.175, 1), opacity 150ms ease-out" : "none",
          }}
        />
        {ADMIN_NAV_GROUPS.map((group, i) => (
          <div key={group.title ?? i} className={cn(i > 0 && "mt-6")}>
            {group.title ? <p className="px-3 pb-2 text-caption font-medium uppercase tracking-wider text-subdued">{group.title}</p> : null}
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ label, href, icon: Icon, badge, children: sub }) => {
                const active = href === current;
                const count = badge && stats ? stats[badge] : 0;
                const rowClass = cn(
                  "focus-ring relative flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-body-sm transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]",
                  active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                );
                if (sub) {
                  const expanded = open.includes(href);
                  return (
                    <li key={href}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen((cur) => (cur.includes(href) ? cur.filter((h) => h !== href) : [...cur, href]))}
                        className={rowClass}
                      >
                        <Icon className={cn("size-[18px] shrink-0 transition-colors duration-150", active && "text-foreground")} aria-hidden />
                        <span className="truncate">{label}</span>
                        <ChevronDown className={cn("ml-auto size-4 shrink-0 transition-transform duration-200", expanded && "rotate-180")} aria-hidden />
                      </button>
                      {expanded ? (
                        <ul className="mt-0.5 flex flex-col gap-0.5">
                          {sub.map((child) => {
                            const childActive = child.href === current;
                            return (
                              <li key={child.href}>
                                <Link
                                  href={child.href}
                                  onClick={onNavigate}
                                  aria-current={childActive ? "page" : undefined}
                                  className={cn(
                                    "focus-ring relative flex h-9 items-center rounded-md pl-11 pr-3 text-body-sm transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]",
                                    childActive ? "font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                                  )}
                                >
                                  <span className="truncate">{child.label}</span>
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </li>
                  );
                }
                return (
                  <li key={href}>
                    <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={rowClass}>
                      <Icon className={cn("size-[18px] shrink-0 transition-colors duration-150", active && "text-foreground")} aria-hidden />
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
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-body-sm font-medium text-foreground" aria-hidden>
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
            onClick={() => void logout()}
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

export function AdminShell({ children, initialTheme = "dark" }: { children: React.ReactNode; initialTheme?: AdminTheme }) {
  const { currentUser, ready } = useAuth();
  const [theme, toggleTheme] = useWorkTheme(initialTheme);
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
  const [titleSlot, setTitleSlot] = React.useState<HTMLElement | null>(null);

  // Hold the sidebar's footprint while the session resolves so the page doesn't jump.
  if (!ready) {
    return (
      <WorkSurface theme={theme}>
        <div className="min-h-screen lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
          <aside className="hidden border-r border-border bg-surface-strong lg:block" />
        </div>
      </WorkSurface>
    );
  }

  // Signed out or not an admin: no sidebar, the page's own role gate explains why.
  if (!isAdmin) {
    return (
      <WorkSurface theme={theme}>
        <div className="container-page flex h-16 items-center">
          <Link href="/" className="focus-ring rounded-sm font-serif-display text-2xl text-foreground">{WORDMARK}</Link>
        </div>
        <main>{children}</main>
      </WorkSurface>
    );
  }

  return (
    <WorkSurface theme={theme}>
    <div className="min-h-screen lg:grid lg:h-dvh lg:grid-cols-[256px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <aside className="sticky top-0 hidden h-dvh border-r border-border bg-surface-strong lg:block">
        <React.Suspense fallback={null}>
          <SidebarBody stats={stats} theme={theme} onToggleTheme={toggleTheme} />
        </React.Suspense>
      </aside>

      <div className="flex min-w-0 flex-col lg:min-h-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background px-4 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  aria-label="Open admin menu"
                  className="focus-ring flex size-11 shrink-0 items-center justify-center rounded-md text-foreground lg:hidden transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-muted active:scale-[0.97]"
                >
                  <Menu className="size-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[280px] bg-surface-strong p-0">
                <SheetTitle className="sr-only">Admin menu</SheetTitle>
                <React.Suspense fallback={null}>
                  <SidebarBody stats={stats} theme={theme} onToggleTheme={toggleTheme} onNavigate={() => setOpen(false)} />
                </React.Suspense>
              </SheetContent>
            </Sheet>
            <div ref={setTitleSlot} className="min-w-0 flex-1" />
          </div>
          <AdminNotificationsMenu />
        </header>
        <main className="min-h-0 flex-1 lg:overflow-y-auto"><AdminTitleSlot.Provider value={titleSlot}>{children}</AdminTitleSlot.Provider></main>
      </div>
    </div>
    </WorkSurface>
  );
}
