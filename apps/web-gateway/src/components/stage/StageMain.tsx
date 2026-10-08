"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { STAGE_ROOMS, roomIndexForPath } from "@/lib/stage/stage-rooms";
import { shouldResetScroll } from "@/lib/stage/scroll-policy";
import { stageStore } from "@/lib/stage/stage-store";

/** On stage routes: a 100svh hero (copy over the photo), then the page on an opaque sheet. Elsewhere: the plain main. */
export function StageMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const room = roomIndexForPath(pathname);
  const hero = useRef<HTMLDivElement>(null);
  const isStage = room !== null;
  const prevPath = useRef<string | null>(null);
  const popTarget = useRef<string | null>(null);

  // Back/forward: remember where the traversal went (capture, so it is recorded before Next handles the same event).
  useEffect(() => {
    const onPop = () => {
      popTarget.current = location.pathname;
    };
    addEventListener("popstate", onPop, { capture: true });
    return () => removeEventListener("popstate", onPop, { capture: true });
  }, []);

  // Runs after Next's segment scroll (it lives in our children): a push into a stage route opens at the hero, not the sheet.
  useLayoutEffect(() => {
    const traversal = popTarget.current === pathname;
    if (shouldResetScroll({ prev: prevPath.current, next: pathname, traversal })) window.scrollTo({ top: 0, behavior: "instant" }); // html is scroll-behavior: smooth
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

  if (room === null) return <main className="flex-1">{children}</main>;
  const { kicker, title, text, cta } = STAGE_ROOMS[room];
  const Title = room === 0 ? "h1" : "p"; // only Home's hero owns the page h1; the other rooms' h1 lives in the sheet

  return (
    <>
      <div ref={hero} className="stage-hero">
        <div className="container-page stage-hero-row">
          <div className="stage-copy">
            <p className="stage-kicker">{kicker}</p>
            <Title className="stage-title">{title}</Title>
            <p className="stage-text">{text}</p>
            {cta.href ? (
              <Link href={cta.href} className="stage-cta">
                {cta.label}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : (
              <button type="button" className="stage-cta">{cta.label}</button>
            )}
          </div>
          <div className="stage-count" aria-hidden="true">
            <span>{`0${room + 1}`}</span>
            <i>
              <b style={{ transform: `scaleX(${(room + 1) / STAGE_ROOMS.length})` }} />
            </i>
            <span>{`0${STAGE_ROOMS.length}`}</span>
          </div>
        </div>
      </div>
      <main className="stage-sheet">{children}</main>
    </>
  );
}
