import { useEffect } from "react";
import { REVEAL, onScreen, revealTargets } from "@/lib/stage/reveal";

/**
 * Plays the sheet's reveal on stage routes (`route` null elsewhere). Only what is off screen when it runs is hidden
 * (data-reveal="pending", globals.css), so nothing flashes at load or on a reload mid-page, and nothing is hidden
 * before hydration, without JS or with reduced motion. Each element flips to "in" once as it scrolls into view and
 * drops its reveal state (and will-change) when the curtain has finished. Content that replaces a loading skeleton
 * is picked up on the next frame. "View full page" sets data-reveal-skip on the sheet for this page view only.
 */
export function useReveal(sheet: React.RefObject<HTMLElement | null>, route: string | null) {
  useEffect(() => {
    const root = sheet.current;
    root?.removeAttribute("data-reveal-skip"); // "View full page" lasts one page view, stage or not
    if (!root || route === null) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seen = new WeakSet<Element>();
    const marked = new Map<Element, number>(); // pending or revealing -> its delay
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const settle = (el: Element) => {
      el.removeAttribute("data-reveal");
      (el as HTMLElement).style.removeProperty("--reveal-delay");
      marked.delete(el);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting, intersectionRatio, boundingClientRect, rootBounds } of entries) {
          // 12% in view, or its first pixel for a leaf taller than the viewport (a very tall one never reaches 12%)
          if (!isIntersecting || (intersectionRatio < 0.12 && boundingClientRect.height <= (rootBounds?.height ?? innerHeight))) continue;
          io.unobserve(target);
          target.setAttribute("data-reveal", "in");
          const t = setTimeout(() => {
            timers.delete(t);
            settle(target);
          }, (marked.get(target) ?? 0) + REVEAL.imageLagMs + REVEAL.imageMs); // the curtain ends last
          timers.add(t);
        }
      },
      { threshold: [0, 0.12], rootMargin: "0px 0px -8% 0px" },
    );
    let frame = 0;
    const scan = () => {
      frame = 0;
      if (root.hasAttribute("data-reveal-skip")) return;
      const vh = innerHeight;
      // [data-no-reveal]: results swapped by a filter click arrive in place, they do not play the entrance again
      const fresh = revealTargets(root).filter(({ el }) => !seen.has(el) && !el.closest("[data-no-reveal]"));
      for (const { el } of fresh) seen.add(el);
      const hide = fresh.filter(({ el }) => !onScreen(el.getBoundingClientRect(), vh)); // every read before any write: one layout
      for (const { el, delay } of hide) {
        (el as HTMLElement).style.setProperty("--reveal-delay", `${delay}ms`);
        el.setAttribute("data-reveal", "pending");
        marked.set(el, delay);
        io.observe(el);
      }
    };
    const mo = new MutationObserver(() => {
      frame ||= requestAnimationFrame(scan);
    });
    scan();
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      cancelAnimationFrame(frame);
      for (const t of timers) clearTimeout(t);
      for (const el of [...marked.keys()]) settle(el); // nothing stays hidden once nobody watches it
    };
  }, [sheet, route]);
}
