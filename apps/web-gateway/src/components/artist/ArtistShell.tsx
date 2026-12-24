"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink, LogOut, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { WORDMARK } from "@/constants/nav";
import { useAuth } from "@/lib/client/hooks";
import { AdminNotificationsMenu } from "@/components/layout/AdminNotificationsMenu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AdminTitleSlot } from "@/components/admin/AdminPageTitle";
import type { AdminTheme } from "@/lib/admin-theme";
import { ARTIST_NAV, activeArtistHref } from "./artist-nav";
import { WorkSurface } from "./WorkSurface";
import { ThemeSwitch, useWorkTheme } from "./WorkTheme";

const rowBase = "focus-ring relative flex h-11 w-full items-center gap-3 rounded-md px-3 text-left text-body-sm transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]";

function SidebarBody({ theme, onToggleTheme, onNavigate }: { theme: AdminTheme; onToggleTheme: () => void; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { currentUser, logout } = useAuth();
  const current = activeArtistHref(pathname);
  const navRef = React.useRef<HTMLElement>(null);
  const [pos, setPos] = React.useState<{ y: number; h: number } | null>(null);
  const [animate, setAnimate] = React.useState(false);

  // The highlight is one element that slides to the current row (continuity between sections), measured from the DOM.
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
  }, [current]);
  // no slide on first paint, or it would fly in from the top
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className="flex h-full flex-col">
      {/* Same height as the page header beside it (h-16), so the two bottom borders run level. */}
      <div className="mb-4 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
        <div>
          <Link href="/artist" onClick={onNavigate} className="focus-ring block w-fit rounded-sm">
            <span className="font-serif-display text-2xl leading-none text-foreground">{WORDMARK}</span>
          </Link>
          <p className="mt-1 text-caption leading-none text-muted-foreground">Artist workspace</p>
        </div>
        <ThemeSwitch theme={theme} onToggle={onToggleTheme} />
      </div>

      <nav ref={navRef} aria-label="Artist" className="relative flex-1 overflow-y-auto px-3 pb-4">
        <span
          aria-hidden
          className="pointer-events-none absolute left-3 right-3 top-0 rounded-md bg-muted"
          style={{
            height: pos?.h ?? 0,
            transform: `translateY(${pos?.y ?? 0}px)`,
            opacity: pos ? 1 : 0,
            transition: animate ? "transform 220ms cubic-bezier(0.77, 0, 0.175, 1), opacity 150ms ease-out" : "none",
          }}
        />
        <ul className="flex flex-col gap-0.5">
          {ARTIST_NAV.map(({ label, href, icon: Icon }) => {
            const active = href === current;
            return (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(rowBase, active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
                >
                  <Icon className="size-[18px] shrink-0" aria-hidden />
                  <span className="truncate">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-border p-3">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-body-sm font-medium text-foreground" aria-hidden>
            {(currentUser?.fullName || currentUser?.email || "A").charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-body-sm font-medium text-foreground">{currentUser?.fullName || "Artist"}</p>
            <p className="truncate text-caption text-muted-foreground">{currentUser?.email}</p>
          </div>
        </div>
        <div className="mt-1 flex flex-col gap-0.5">
          <Link href="/" className={cn(rowBase, "text-muted-foreground hover:bg-muted hover:text-foreground")}>
            <ExternalLink className="size-[18px]" aria-hidden />
            View storefront
          </Link>
          <button type="button" onClick={() => void logout()} className={cn(rowBase, "text-muted-foreground hover:bg-destructive-soft hover:text-destructive-foreground")}>
            <LogOut className="size-[18px]" aria-hidden />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Everything under /artist: a left sidebar, a top bar with the notification bell, and the page. It wears the work theme
 * (flat-ink glass, see globals.css) and hands its own element to Radix so popups and sheets inherit that theme.
 */
export function ArtistShell({ children, initialTheme = "dark" }: { children: React.ReactNode; initialTheme?: AdminTheme }) {
  const { currentUser, ready } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [titleSlot, setTitleSlot] = React.useState<HTMLElement | null>(null);
  const [theme, toggleTheme] = useWorkTheme(initialTheme);
  const isArtist = currentUser?.role === "artist";
  const isListingsPage = usePathname() === "/artist";

  return (
    <WorkSurface theme={theme}>
        {!ready ? (
          // hold the sidebar footprint while the session resolves so the page does not jump
          <div className="min-h-screen lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
            <aside className="hidden border-r border-border bg-surface-strong lg:block" />
            <main className="min-w-0">{children}</main>
          </div>
        ) : !isArtist ? (
          // signed out, a buyer or an admin: no workspace chrome, the page's own role gate explains why
          <div className="min-h-screen">
            <div className="container-page flex h-16 items-center">
              <Link href="/" className="focus-ring rounded-sm font-serif-display text-2xl text-foreground">{WORDMARK}</Link>
            </div>
            <main>{children}</main>
          </div>
        ) : (
          <div
            data-artist-listings-workspace={isListingsPage ? "" : undefined}
            className={cn(
              "lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]",
              isListingsPage ? "fixed inset-0 overflow-hidden bg-background" : "min-h-screen lg:h-dvh lg:overflow-hidden",
            )}
          >
            <aside className="sticky top-0 hidden h-dvh border-r border-border bg-surface-strong lg:block">
              <SidebarBody theme={theme} onToggleTheme={toggleTheme} />
            </aside>
            <div className={cn("flex min-w-0 flex-col lg:min-h-0", isListingsPage && "h-full min-h-0")}>
              <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4 lg:px-8">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Sheet open={open} onOpenChange={setOpen}>
                    <SheetTrigger asChild>
                      <button type="button" aria-label="Open artist menu" className="focus-ring flex size-11 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-muted lg:hidden">
                        <Menu className="size-5" />
                      </button>
                    </SheetTrigger>
                    <SheetContent side="left" className="w-[280px] bg-surface-strong p-0">
                      <SheetTitle className="sr-only">Artist menu</SheetTitle>
                      <SidebarBody theme={theme} onToggleTheme={toggleTheme} onNavigate={() => setOpen(false)} />
                    </SheetContent>
                  </Sheet>
                  <div ref={setTitleSlot} className="min-w-0 flex-1" />
                </div>
                <AdminNotificationsMenu basePath="/api/notifications" fallbackLink="/artist" />
              </header>
              <main className={cn("min-h-0 flex-1", isListingsPage ? "overflow-hidden" : "lg:overflow-y-auto")}>
                <AdminTitleSlot.Provider value={titleSlot}>{children}</AdminTitleSlot.Provider>
              </main>
            </div>
          </div>
        )}
    </WorkSurface>
  );
}
