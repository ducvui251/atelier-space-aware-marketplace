import { useLayoutEffect, useRef, useState } from "react";
import { flushSync, preload } from "react-dom";
import { createStageController, type StageView } from "@/lib/stage/stage-controller";
import { shot } from "@/lib/stage/stage-math";
import { STAGE_ROOMS, stageCapability } from "@/lib/stage/stage-rooms";
import { stageActions, stageStore } from "@/lib/stage/stage-store";

/** Room stills per layer: W (walls), the arch window inside W, and bFull behind W; "light" = beyond the exhibition door. */
export type Photos = { walls: number; arch: number | "light" | null; full: number | "light" | null };

export const pct = (n: number) => `${n * 100}%`;
export const srcSet = (stem: string, ext: string) => `${stem}-1280.${ext} 1280w, ${stem}-1920.${ext} 1920w`;
export const STAGE_SIZES = "max(100vw, 177.78vh)"; // every layer and the preloads: one candidate, one file per room
const MOVING = "transform, opacity";
const photosKey = (p: Photos | null) => String(p && [p.walls, p.arch, p.full]);
const connection = () => (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;

/** Read live: reduced motion and the connection can change mid-session. */
export function liveCapability() {
  const c = connection();
  return stageCapability({ reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, saveData: !!c?.saveData, effectiveType: c?.effectiveType });
}

/** Low-priority preload of the stills from `from` to `to` (either order), except the one on show; none on save-data or once the stage is off. */
function preloadRooms(from: number, to: number, shown: number) {
  if (connection()?.saveData || stageStore.get() === "off") return;
  for (let i = Math.max(0, Math.min(from, to)); i <= Math.min(STAGE_ROOMS.length - 1, Math.max(from, to)); i++) {
    if (i === shown) continue;
    const { image } = STAGE_ROOMS[i];
    preload(`${image}-1280.avif`, { as: "image", type: "image/avif", imageSrcSet: srcSet(image, "avif"), imageSizes: STAGE_SIZES, fetchPriority: "low" });
  }
}

/**
 * What each layer shows for a view (the prototype's render()): which room stills, and the transform/opacity the
 * frame loop writes. A hop dollies W (outer room) into its arch, the inner room shows through the arch window and
 * full frame behind; the door is the same shot into room 3's door with the light beyond; a cross-fade lays W over
 * bFull. null = no stage.
 */
export function layerStyles(view: StageView, rooms = STAGE_ROOMS) {
  const { room, crossfade } = view;
  if (room === null) return null;
  const move = view.hop ?? (view.door && { outer: room, inner: "light" as const, t: view.door.t });
  if (move) {
    const { arch } = rooms[move.outer];
    const rush = view.hop?.rush;
    const s = shot(arch, move.t, rush ? { rush: { g: (rush.i + rush.p) / rush.n, n: rush.n } } : {});
    const filter = rush ? `blur(${s.blurPx}px)` : undefined; // only a rush is blurred; the loop resets it to none otherwise
    const origin = `${pct(arch.cx)} ${pct(arch.cy)}`;
    const photos: Photos = { walls: move.outer, arch: move.inner, full: move.inner };
    return {
      photos,
      walls: { transform: `translate(${s.translateXPct}%, ${s.translateYPct}%) scale(${s.scale})`, transformOrigin: origin, opacity: s.wallOpacity, willChange: MOVING, filter },
      full: { transform: `scale(${s.settle})`, opacity: 1, willChange: MOVING, filter },
      bloom: { transform: `scale(${s.bloomSizePct / 70})`, transformOrigin: origin, opacity: s.bloom }, // static 70% gradient (R1)
    };
  }
  // At rest (and in the exit wait) bFull holds the same still under W, so a remounted walls <img> never shows the dark stage.
  const willChange = crossfade ? MOVING : "auto";
  return {
    photos: { walls: room, arch: null, full: crossfade ? crossfade.to : room },
    walls: { transform: "none", opacity: crossfade ? 1 - crossfade.t : 1, willChange },
    full: { transform: "none", opacity: crossfade ? crossfade.t : 1, willChange },
    bloom: { transform: "none", opacity: 0 },
  };
}

/**
 * The white-out, a fixed layer outside the stage so it outlives the route change into the viewer. It blocks clicks
 * through the door shot, fades in over the shot's settle (t .78..1) so the push lands on white, holds while the veil
 * is up and fades out over 300 ms once it drops.
 */
export function veilStyle({ door, veil }: StageView) {
  if (veil) return { opacity: 1, transition: "none", pointerEvents: "auto" };
  if (door) return { opacity: Math.max(0, (door.t - 0.78) / 0.22), transition: "none", pointerEvents: "auto" }; // .78: the dolly's end
  return { opacity: 0, transition: "opacity 300ms linear", pointerEvents: "none" };
}

/**
 * Drives the Stage from the route: the controller travels on pathname changes, and a frame loop (only while a trip,
 * the door shot or the veil runs, exit wait included) writes layerStyles straight to the layer nodes. React
 * re-renders only when a layer's still changes (hop boundaries); the hero copy state goes to stageStore for StageMain.
 */
export function useStageView(room: number | null) {
  // "off" (2g) also cross-fades: one short fade per navigation instead of a long frame loop.
  const [controller] = useState(() => createStageController({ mode: () => (liveCapability() === "full" ? "full" : "fade") }));
  const [photos, setPhotos] = useState<Photos | null>(room === null ? null : { walls: room, arch: null, full: room });
  const shown = useRef(photos);
  const walls = useRef<HTMLDivElement>(null);
  const full = useRef<HTMLDivElement>(null);
  const bloom = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    // One clock for setRoute and tick: a rAF timestamp can precede this performance.now().
    controller.setRoute(room, performance.now());
    const at = shown.current?.walls;
    if (room !== null && at !== undefined) preloadRooms(at, room, at); // every still the trip passes through
    let live = true; // a cleanup run inside a frame (flushSync commit) must not leave a second loop behind
    let onVeil: (() => void) | null = null; // the door button's navigation; dropped if the route changes first
    let id = 0;
    function frame() {
      const view = controller.tick(performance.now());
      const l = layerStyles(view);
      stageStore.setCopy(view.copyRoom, view.copy === "visible");
      const next = l && l.photos;
      if (photosKey(next) !== photosKey(shown.current)) {
        shown.current = next;
        flushSync(() => setPhotos(next)); // commit the new stills before this frame's styles land on them
      }
      if (l) {
        if (walls.current) Object.assign(walls.current.style, { filter: "none" }, l.walls);
        if (full.current) Object.assign(full.current.style, { filter: "none" }, l.full);
        if (bloom.current) Object.assign(bloom.current.style, l.bloom);
      }
      if (veil.current) Object.assign(veil.current.style, veilStyle(view));
      if (!live) return;
      if (view.veil && onVeil) {
        onVeil(); // once: the page is white now
        onVeil = null;
      }
      if (view.veil || (view.room !== null && view.copy === "hidden")) id = requestAnimationFrame(frame); // travel, door or veil
      else if (view.room !== null) preloadRooms(view.room - 1, view.room + 1, view.room); // settled: the neighbours, on demand
    }
    id = requestAnimationFrame(frame);
    stageActions.enter = (done) => {
      const how = controller.enter(performance.now());
      if (how === "now") return done(); // fade mode (reduced motion, save-data, 2g): no door, no white flash
      if (!how) return;
      onVeil = done;
      cancelAnimationFrame(id); // the loop sleeps at idle
      id = requestAnimationFrame(frame);
    };
    return () => {
      live = false;
      cancelAnimationFrame(id);
      stageActions.enter = null;
    };
  }, [controller, room]);

  return { photos, walls, full, bloom, veil };
}
