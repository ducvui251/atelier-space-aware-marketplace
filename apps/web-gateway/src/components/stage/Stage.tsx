"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { STAGE_ROOMS, roomIndexForPath } from "@/lib/stage/stage-rooms";
import { SCRIM_VARS } from "@/lib/stage/stage-scrim";
import { dimOpacity, dimStyles } from "@/lib/stage/stage-glass";
import { serverStageMode, stageStore } from "@/lib/stage/stage-store";
import { STAGE_SIZES, liveCapability, pct, srcSet, useStageView } from "./use-stage-view";

/** One room still (the key gives each room a fresh <img> and its own load/error state), or the light beyond the door. */
function Photo({ room, ref, high = false }: { room: number | "light"; ref?: React.Ref<HTMLImageElement>; high?: boolean }) {
  if (room === "light") return <div className="stage-light" />;
  const { id, image } = STAGE_ROOMS[room];
  return (
    <picture key={id}>
      <source type="image/avif" srcSet={srcSet(image, "avif")} sizes={STAGE_SIZES} />
      <img
        ref={ref}
        src={`${image}-1280.webp`}
        srcSet={srcSet(image, "webp")}
        sizes={STAGE_SIZES}
        alt=""
        fetchPriority={high ? "high" : "auto"}
        draggable={false}
        onError={() => stageStore.set("off")}
      />
    </picture>
  );
}

/** Fixed photographic layers behind the page on stage routes (prototype: bFull, W = A + arch window, bloom). */
export function Stage() {
  const room = roomIndexForPath(usePathname());
  const mode = useSyncExternalStore(stageStore.subscribe, stageStore.get, serverStageMode);
  const { photos, walls, full, bloom, veil } = useStageView(room);
  const img = useRef<HTMLImageElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const shown = room !== null && mode !== "off" && photos !== null;

  useEffect(() => {
    if (liveCapability() === "off") stageStore.set("off");
  }, []);

  // The SSR'd still can fail before hydration attaches onError.
  useEffect(() => {
    if (img.current?.complete && !img.current.naturalWidth) stageStore.set("off");
  }, [photos?.walls]);

  // The photo dims and softens as the page scrolls over it while the hero scrim hands over to the dim: opacity only,
  // one frame per burst of scroll events, idle otherwise.
  useEffect(() => {
    const [el, sc] = [dim.current, scrim.current];
    if (!el || !sc) return;
    const hero = document.querySelector<HTMLElement>(".stage-hero");
    let frame = 0;
    const update = () => {
      frame = 0;
      const o = dimStyles(dimOpacity(scrollY, hero?.offsetHeight ?? 0));
      el.style.opacity = String(o.dim);
      sc.style.opacity = String(o.scrim);
    };
    // The cards' live blur is what costs frames over moving content: it is switched off while the page scrolls and
    // back on 150 ms after it stops (the photo behind is already soft, so the swap is barely visible).
    const root = document.documentElement;
    let idle = 0;
    const schedule = () => {
      root.dataset.scrolling = "";
      clearTimeout(idle);
      idle = window.setTimeout(() => delete root.dataset.scrolling, 150);
      frame ||= requestAnimationFrame(update);
    };
    update(); // mount, reload mid-page, and the next room's route (its scroll reset already ran in StageMain's layout effect)
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      delete root.dataset.scrolling;
      removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
    };
  }, [shown, room]);

  // The white-out lives outside the stage, keyed so it keeps its DOM node (and the opacity the frame loop wrote)
  // when the layers go: it must outlive the route change into the viewer.
  const veilLayer = <div key="veil" ref={veil} className="stage-veil" aria-hidden="true" />;
  if (!shown) return veilLayer;
  const { arch } = STAGE_ROOMS[photos.walls]; // the arch the camera walks through: the outer room's

  return (
    <>
      <div className="stage" aria-hidden="true">
        <div className="stage-frame">
          <div ref={full} className="stage-full">
            {photos.full !== null && <Photo room={photos.full} />}
          </div>
          <div ref={walls} className="stage-walls">
            {/* high only at rest: in travel the stills are the low-priority preloads already on their way */}
            <Photo room={photos.walls} ref={img} high={photos.arch === null && photos.full === photos.walls} />
            <div
              className="stage-arch"
              style={{ left: pct(arch.cx - arch.w / 2), top: pct(arch.cy - arch.h / 2), width: pct(arch.w), height: pct(arch.h) }}
            >
              {photos.arch !== null && <Photo room={photos.arch} />}
            </div>
          </div>
          <div
            ref={bloom}
            className="stage-bloom"
            style={{ background: `radial-gradient(ellipse at ${pct(arch.cx)} ${pct(arch.cy)}, rgb(255 226 170 / 0.95), rgb(255 226 170 / 0) 70%)` }}
          />
        </div>
        <div ref={scrim} className="stage-fx stage-scrim" style={SCRIM_VARS as React.CSSProperties} />
        <div className="stage-fx stage-vignette" />
        <div className="stage-fx stage-grain" />
        <div ref={dim} className="stage-fx stage-dim" />
      </div>
      {veilLayer}
    </>
  );
}
