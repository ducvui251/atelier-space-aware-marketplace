"use client";

import * as React from "react";
import { X } from "lucide-react";

const DISMISSED_KEY = "atelier.banner.dismissed";

/** Announcement bar above the storefront header. Dismissal lasts for the session and resets when the text changes. */
export function SiteBanner() {
  const [banner, setBanner] = React.useState<{ text: string; enabled: boolean } | null>(null);
  const [dismissedText, setDismissedText] = React.useState<string | null>(null);

  React.useEffect(() => {
    try { setDismissedText(sessionStorage.getItem(DISMISSED_KEY)); } catch { /* storage blocked: bar just stays dismissible per render */ }
    fetch("/api/site/banner")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setBanner(data))
      .catch(() => undefined);
  }, []);

  if (!banner?.enabled || !banner.text || dismissedText === banner.text) return null;

  return (
    <div role="region" aria-label="Announcement" className="fade-in relative flex min-h-11 items-center justify-center bg-primary px-12 text-center text-body-sm text-primary-foreground">
      <p className="text-pretty">{banner.text}</p>
      <button
        type="button"
        aria-label="Dismiss announcement"
        onClick={() => {
          setDismissedText(banner.text);
          try { sessionStorage.setItem(DISMISSED_KEY, banner.text); } catch { /* ignore */ }
        }}
        className="focus-ring absolute right-1 top-0 flex size-11 items-center justify-center rounded-md transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
