"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { STAGE_ROOMS, roomIndexForPath, stageCapability } from "@/lib/stage/stage-rooms";
import { serverStageMode, stageStore } from "@/lib/stage/stage-store";

const srcSet = (stem: string, ext: string) => `${stem}-1280.${ext} 1280w, ${stem}-1920.${ext} 1920w`;
const pct = (n: number) => `${n * 100}%`;

/** Fixed photographic layers behind the page on stage routes (prototype: bFull, W = A + arch window, bloom). Static for now. */
export function Stage() {
  const room = roomIndexForPath(usePathname());
  const mode = useSyncExternalStore(stageStore.subscribe, stageStore.get, serverStageMode);
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const env = { reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, saveData: !!c?.saveData, effectiveType: c?.effectiveType };
    if (stageCapability(env) === "off") stageStore.set("off");
  }, []);

  // The SSR'd still can fail before hydration attaches onError.
  useEffect(() => {
    if (img.current?.complete && !img.current.naturalWidth) stageStore.set("off");
  }, [room]);

  if (room === null || mode === "off") return null;
  const { id, image, arch } = STAGE_ROOMS[room];

  return (
    <div className="stage" aria-hidden="true">
      <div className="stage-frame">
        <div className="stage-full" />
        <div className="stage-walls">
          <picture key={id}>
            <source type="image/avif" srcSet={srcSet(image, "avif")} sizes="max(100vw, 177.78vh)" />
            <img
              ref={img}
              src={`${image}-1280.webp`}
              srcSet={srcSet(image, "webp")}
              sizes="max(100vw, 177.78vh)"
              alt=""
              fetchPriority="high"
              draggable={false}
              onError={() => stageStore.set("off")}
            />
          </picture>
          <div
            className="stage-arch"
            style={{ left: pct(arch.cx - arch.w / 2), top: pct(arch.cy - arch.h / 2), width: pct(arch.w), height: pct(arch.h) }}
          />
        </div>
        <div
          className="stage-bloom"
          style={{ background: `radial-gradient(ellipse at ${pct(arch.cx)} ${pct(arch.cy)}, rgb(255 226 170 / 0.95), rgb(255 226 170 / 0) 70%)` }}
        />
      </div>
      <div className="stage-fx stage-scrim" />
      <div className="stage-fx stage-vignette" />
      <div className="stage-fx stage-grain" />
    </div>
  );
}
