"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { createNavigationProgress } from "@/lib/client/navigation-progress";
import { hasNestedInteractive, shouldStartProgress } from "@/lib/client/should-start-progress";

const controller = createNavigationProgress();

/** Thin top bar shown while an internal navigation takes longer than ~120 ms. */
export function NavigationProgress() {
  const [{ visible, progress }, setState] = useState({ visible: false, progress: 0 });
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => controller.subscribe(setState), []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const a = target?.closest?.("a[href]") as HTMLAnchorElement | null | undefined;
      if (a && target && hasNestedInteractive(target, a)) return;
      const anchor = a ? { href: a.href, target: a.target, hasDownload: a.hasAttribute("download") } : null;
      if (shouldStartProgress(event, anchor, window.location.href)) controller.start();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    controller.finish();
  }, [pathname, searchParams]);

  return (
    <div
      aria-hidden
      className="nav-progress"
      style={{ transform: `scaleX(${progress})`, opacity: visible ? 1 : 0 }}
    />
  );
}
