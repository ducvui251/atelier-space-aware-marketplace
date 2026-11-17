"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDown, ArrowRight } from "lucide-react";
import { STAGE_ROOMS, glassPageBackdrop, isGlassLanding, roomIndexForPath } from "@/lib/stage/stage-rooms";
import { shouldResetScroll } from "@/lib/stage/scroll-policy";
import { serverStageCopy, stageActions, stageStore } from "@/lib/stage/stage-store";
import { entryActions, preloadImage } from "@/lib/entry/entry-store";
import { GALLERY_STILL } from "@/lib/entry/room-still";
import { useReveal } from "./use-reveal";

/** On stage routes: a 100svh hero (copy over the photo), then the page on the glass sheet over the photo. Elsewhere: the plain main. */
export function StageMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const room = roomIndexForPath(pathname);
  const hero = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const isStage = room !== null;
  const isDoor = room !== null && STAGE_ROOMS[room].cta.href === null; // the exhibition door room
  const latest = useRef<{ slug: string; title: string; imageUrl: string; count?: number } | null>(null); // the room behind the door; null = none, still loading, or the lookup failed
  const prevPath = useRef<string | null>(null);
  const popTarget = useRef<string | null>(null);
  const { copyRoom, copyVisible } = useSyncExternalStore(stageStore.subscribe, stageStore.getCopy, serverStageCopy);

  // The door room looks up the latest published exhibition when it shows (a tiny GET); leaving it aborts the lookup.
  useEffect(() => {
    if (!isDoor) return;
    const ac = new AbortController();
    fetch("/api/exhibitions/latest", { signal: ac.signal })
      .then((r) => r.json())
      .then(
        (d: { slug?: string | null; title?: string; imageUrl?: string; count?: number }) => {
          latest.current = d.slug ? { slug: d.slug, title: d.title ?? "", imageUrl: d.imageUrl || GALLERY_STILL, count: d.count } : null;
          if (latest.current) preloadImage(latest.current.imageUrl); // the door shot takes seconds: the room's picture is in the cache before the white-out
        },
        () => {}, // offline or aborted: the button keeps pointing at the list
      );
    return () => ac.abort();
  }, [isDoor]);

  // Door shot, then the viewer; with nothing to enter yet the list below is the way in (never a dead button).
  const enterExhibition = () => {
    const door = latest.current;
    if (!door) {
      sheet.current?.scrollIntoView(); // html is scroll-behavior: smooth, and reduced motion turns that off
      return;
    }
    const href = `/exhibitions/${encodeURIComponent(door.slug)}?enter=1`; // straight into the 3D viewer
    router.prefetch(href);
    // Once the light beyond the door covers the page, the room's picture takes over from the white (it stays until the room stands).
    (stageActions.enter ?? ((onVeil) => onVeil()))(() => {
      entryActions.begin({ href, title: door.title, imageUrl: door.imageUrl, count: door.count });
      router.push(href);
    });
  };

  // Back/forward: remember where the traversal went (capture, so it is recorded before Next handles the same event).
  useEffect(() => {
    const onPop = () => {
      popTarget.current = location.pathname;
      // The browser restores the old scroll position; under html's scroll-behavior: smooth it glided there from the top.
      const html = document.documentElement;
      html.style.scrollBehavior = "auto";
      setTimeout(() => html.style.removeProperty("scroll-behavior"), 1000); // ponytail: fixed window, the restore lands within ~100 ms here
    };
    addEventListener("popstate", onPop, { capture: true });
    return () => removeEventListener("popstate", onPop, { capture: true });
  }, []);

  // Runs after Next's segment scroll (it lives in our children): a push into a stage route opens at the hero, not the
  // sheet, unless it targets an anchor (/#collections), which Next scrolls to.
  useLayoutEffect(() => {
    const traversal = popTarget.current === pathname;
    if (shouldResetScroll({ prev: prevPath.current, next: pathname, traversal, hash: location.hash !== "" })) window.scrollTo({ top: 0, behavior: "instant" }); // html is scroll-behavior: smooth
    prevPath.current = pathname;
    popTarget.current = null;
  }, [pathname]);

  // hero -> sheet once the hero's bottom edge passes under the header (73px = md:h-[72px] + border); never scrolls anything.
  useEffect(() => {
    if (!hero.current) return;
    const io = new IntersectionObserver(
      (entries) => stageStore.set(entries[entries.length - 1].isIntersecting ? "hero" : "sheet"), // a batch can hold several; the last is current
      { rootMargin: "-73px 0px 0px 0px" },
    );
    io.observe(hero.current);
    return () => {
      io.disconnect();
      // The next stage visit starts in the hero: a push lands at the top (shouldResetScroll above); after a reload or
      // back/forward the observer's first callback corrects the mode to the restored scroll.
      stageStore.set("hero");
    };
  }, [isStage]);

  useReveal(sheet, isStage ? pathname : null);

  // "View full page": the anchor's own jump would glide (html is scroll-behavior: smooth) and keep the reveal waiting,
  // so jump at once with everything shown; the anchor still moves the focus start and works without JS.
  const viewFullPage = (e: React.MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // new tab/window etc.: the browser's own
    sheet.current?.setAttribute("data-reveal-skip", "");
    sheet.current?.scrollIntoView({ behavior: "instant" });
  };

  // The copy follows the camera: the old room's copy leaves when travel starts, the new one arrives with it.
  const shown = copyRoom ?? room ?? 0; // off-stage there is no hero; 0 only keeps the lookup valid
  const { kicker, title, text, cta } = STAGE_ROOMS[shown];
  const Title = room === 0 ? "h1" : "p"; // by the page, not the copy: only Home's hero owns the page h1

  // One shape on every route (hero slot, then main), so moving between a stage and a detail route never remounts the page.
  return (
    <>
      {isStage && (
        <div ref={hero} className="stage-hero">
          <div className="container-page stage-hero-row">
            <div className="stage-copy" data-copy={copyVisible ? "visible" : "hidden"} inert={!copyVisible}>
              <p className="stage-kicker">{kicker}</p>
              <Title className="stage-title">{title}</Title>
              <p className="stage-text">{text}</p>
              {/* a stable wrapper fades in even when the CTA itself swaps between link and button */}
              <div className="stage-actions">
                {cta.href ? (
                  <Link href={cta.href} className="stage-cta">
                    {cta.label}
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                ) : (
                  <button type="button" className="stage-cta" onClick={enterExhibition}>
                    {cta.label}
                  </button>
                )}
                <a href="#stage-content" className="stage-ghost" onClick={viewFullPage}>
                  View full page
                  <ArrowDown className="size-4" aria-hidden />
                </a>
                {shown > 0 && (
                  <Link href={STAGE_ROOMS[shown - 1].route} className="stage-back" aria-label={`Back to ${STAGE_ROOMS[shown - 1].label}`}>
                    Back
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      <main ref={sheet} id={isStage ? "stage-content" : undefined} className={isStage || isGlassLanding(pathname) || glassPageBackdrop(pathname) ? "stage-sheet" : "flex-1"}>
        {children}
      </main>
    </>
  );
}
