"use client";

import * as React from "react";
import { X } from "lucide-react";

const DISMISSED_KEY = "atelier.banner.dismissed";
const PIXELS_PER_SECOND = 60;

/** One loop of the ticker: the text's width at a readable speed, never quicker than 8 s. */
export function bannerDurationSeconds(textWidthPx: number): number {
  return Math.max(8, Math.round(textWidthPx / PIXELS_PER_SECOND));
}

/** The announcement bar itself, hook-free for tests. A text that does not fit scrolls (two copies, the second hidden from screen readers). */
export function BannerView({ text, scroll, durationSeconds, onDismiss, measureRef, barRef }: {
  text: string;
  scroll: boolean;
  durationSeconds: number;
  onDismiss: () => void;
  measureRef?: React.Ref<HTMLSpanElement>;
  barRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div ref={barRef} role="region" aria-label="Announcement" className="fade-in relative flex min-h-10 items-center bg-primary text-body-sm text-primary-foreground">
      {/* Off-screen copy used only to measure how wide the text is on one line. */}
      <span ref={measureRef} aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap px-12">{text}</span>
      {scroll ? (
        <div className="banner-marquee min-w-0 flex-1 overflow-hidden">
          <div className="banner-marquee-track flex w-max" style={{ "--banner-duration": `${durationSeconds}s` } as React.CSSProperties}>
            <span className="whitespace-nowrap px-12">{text}</span>
            <span aria-hidden="true" className="whitespace-nowrap px-12">{text}</span>
          </div>
        </div>
      ) : (
        <p className="min-w-0 flex-1 px-12 text-center text-pretty">{text}</p>
      )}
      <button
        type="button"
        aria-label="Dismiss announcement"
        onClick={onDismiss}
        className="focus-ring absolute right-1 top-0 flex size-10 items-center justify-center rounded-md bg-primary transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/**
 * Announcement bar under the storefront header. Dismissal lasts for the session and resets when the text changes. A
 * text wider than the bar scrolls like a ticker (paused on hover, still for people who ask for reduced motion).
 */
export function SiteBanner() {
  const [banner, setBanner] = React.useState<{ text: string; enabled: boolean } | null>(null);
  const [dismissedText, setDismissedText] = React.useState<string | null>(null);
  const [textWidth, setTextWidth] = React.useState(0);
  const [barWidth, setBarWidth] = React.useState(0);
  const [reduceMotion, setReduceMotion] = React.useState(false);
  const measureRef = React.useRef<HTMLSpanElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    try { setDismissedText(sessionStorage.getItem(DISMISSED_KEY)); } catch { /* storage blocked: bar just stays dismissible per render */ }
    fetch("/api/site/banner")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setBanner(data))
      .catch(() => undefined);
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(query.matches);
    const onChange = () => setReduceMotion(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const visible = Boolean(banner?.enabled && banner.text && dismissedText !== banner.text);
  React.useLayoutEffect(() => {
    if (!visible) return;
    const measure = () => {
      setTextWidth(measureRef.current?.offsetWidth ?? 0);
      setBarWidth(barRef.current?.clientWidth ?? 0);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [visible, banner?.text]);

  if (!visible || !banner) return null;
  return (
    <BannerView
      text={banner.text}
      scroll={!reduceMotion && textWidth > barWidth}
      durationSeconds={bannerDurationSeconds(textWidth)}
      measureRef={measureRef}
      barRef={barRef}
      onDismiss={() => {
        setDismissedText(banner.text);
        try { sessionStorage.setItem(DISMISSED_KEY, banner.text); } catch { /* ignore */ }
      }}
    />
  );
}
