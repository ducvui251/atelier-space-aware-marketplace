"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";
import { LoadingRing } from "./LoadingRing";
import { ARRIVE_MS, DWELL_MS, GIVE_UP_MS, OPEN_MS, REASSURE_MS, arriveAt, entryActions, entryLine, entryStore } from "@/lib/entry/entry-store";

export const useEntry = () => useSyncExternalStore(entryStore.subscribe, entryStore.getSnapshot, entryStore.getServerSnapshot);

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Shows its children (a route's loading skeleton) unless a walk-in is under way: then the threshold is the loading screen. */
export function EntryGate({ children }: { children: React.ReactNode }) {
  return useEntry().active ? null : children;
}

/**
 * The walk-in overlay, mounted once in the root layout. It opens the card's room picture up to the whole window, waits in the
 * doorway (the loading ring, the room's name and one quiet line, all over the picture) and dissolves into the room once the viewer
 * says it is standing. Exit or Esc steps back; a page with no room to enter, or a long hang, lets it go.
 */
export function EntryThreshold() {
  const s = useEntry();
  const router = useRouter();
  const pathname = usePathname();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [arriving, setArriving] = useState(false);
  const [slow, setSlow] = useState(false);
  const [stillLoaded, setStillLoaded] = useState(false);
  const [, setTick] = useState(0);
  const committed = useRef(false);
  const target = s.href.split("?")[0];

  // A new entry: open the picture up from the card (or fade it in when it starts full-bleed).
  useLayoutEffect(() => {
    if (!s.active) return;
    setOpen(false);
    setArriving(false);
    setSlow(false);
    setStillLoaded(false);
    committed.current = false;
    const el = root.current;
    const reduced = reducedMotion();
    if (el && s.from && !reduced) {
      el.animate(
        [
          { left: `${s.from.left}px`, top: `${s.from.top}px`, width: `${s.from.width}px`, height: `${s.from.height}px`, borderRadius: "10px" },
          { left: "0px", top: "0px", width: "100vw", height: "100dvh", borderRadius: "0px" },
        ],
        { duration: OPEN_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    } else if (el) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 150 : 400, easing: "ease-out" });
    }
    const raf = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(raf);
  }, [s.key, s.active]); // eslint-disable-line react-hooks/exhaustive-deps -- from/active are read at the moment the entry begins

  // Dissolve into the room once it is ready and the picture has dwelled; then let go.
  useEffect(() => {
    if (!s.active) return;
    const at = arriveAt(s, reducedMotion());
    if (at === null) return;
    let done: number | undefined;
    const t = window.setTimeout(() => {
      setArriving(true);
      done = window.setTimeout(() => entryActions.end(), reducedMotion() ? 150 : ARRIVE_MS);
    }, Math.max(0, at - Date.now()));
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(done);
    };
  }, [s.active, s.key, s.readyAt, s.beganAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-draw every 100 ms while it waits, so the line and the hairline follow the clock (see `shown` below).
  useEffect(() => {
    if (!s.active || arriving) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 100);
    return () => window.clearInterval(id);
  }, [s.active, s.key, arriving]);

  // Reassure when it is slow; give up (and let the page show) when it hangs for good.
  useEffect(() => {
    if (!s.active) return;
    const slowTimer = window.setTimeout(() => setSlow(true), REASSURE_MS);
    const giveUp = window.setTimeout(() => entryActions.end(), GIVE_UP_MS);
    return () => {
      window.clearTimeout(slowTimer);
      window.clearTimeout(giveUp);
    };
  }, [s.active, s.key]);

  const stepOut = () => {
    const escape = s.escape;
    entryActions.end();
    (escape ?? (() => router.back()))();
  };

  // Esc or the browser's Back steps out before the room is up; leaving the room's route any other way ends it too.
  useEffect(() => {
    if (!s.active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && s.readyAt === null) stepOut();
    };
    const onPop = () => entryActions.end();
    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
    };
  }, [s.active, s.readyAt, s.escape, router]); // eslint-disable-line react-hooks/exhaustive-deps -- stepOut only reads what is listed
  useEffect(() => {
    if (!s.active) return;
    if (pathname === target) committed.current = true;
    else if (committed.current) entryActions.end();
  }, [pathname, s.active, target]);

  if (!s.active) return null;
  const ready = s.readyAt !== null;
  // What is shown never runs ahead of the clock: a room that is already cached (a second visit) still passes through the same
  // beats in order instead of jumping to the last line, and a slow room shows its real progress once the dwell is over.
  const paced = Math.min(99, ((Date.now() - s.beganAt) / (OPEN_MS + DWELL_MS)) * 100);
  const shown = ready ? 100 : Math.round(Math.min(s.progress || 0, paced));
  const line = entryLine(shown, s.count, ready, slow && !ready);

  return (
    <div
      ref={root}
      role="status"
      aria-live="polite"
      aria-label={`Entering ${s.title}`}
      className="fixed left-0 top-0 z-[80] h-dvh w-screen overflow-hidden bg-ink"
      style={{ opacity: arriving ? 0 : 1, transition: `opacity ${ARRIVE_MS - 100}ms cubic-bezier(0.65, 0, 0.35, 1)` }}
    >
      {/* eslint-disable @next/next/no-img-element -- both pictures are already in the cache: the clicked one is on screen, the still was preloaded */}
      <div
        className="absolute inset-0"
        style={{
          transformOrigin: "58% 62%",
          // a slow forward drift while it waits, then it pushes past you as it dissolves (one transition, so the hand-over is smooth)
          transform: reducedMotion() ? undefined : arriving ? "scale(1.32)" : open ? "scale(1.08)" : "scale(1)",
          transition: arriving ? `transform ${ARRIVE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)` : "transform 20s linear",
        }}
      >
        {/* what the visitor clicked on stays until the room's own still has arrived, so nothing ever pops in over a dark box */}
        {s.placeholderUrl ? <img src={s.placeholderUrl} alt="" className="absolute inset-0 size-full object-cover" /> : null}
        <img
          ref={(el) => { if (el?.complete && el.naturalWidth > 0 && !stillLoaded) setStillLoaded(true); }}
          src={s.imageUrl}
          alt=""
          onLoad={() => setStillLoaded(true)}
          className="absolute inset-0 size-full object-cover transition-opacity duration-700"
          style={{ opacity: stillLoaded || !s.placeholderUrl ? 1 : 0 }}
        />
      </div>
      {/* eslint-enable @next/next/no-img-element */}
      <div
        className="absolute inset-0 bg-[radial-gradient(circle_at_50%_44%,rgb(31_27_24/0.85)_0,rgb(31_27_24/0.5)_34%,rgb(31_27_24/0.2)_75%),linear-gradient(to_top,rgb(31_27_24/0.7),transparent_45%)] transition-opacity duration-500"
        style={{ opacity: open && !arriving ? 1 : 0 }}
      />
      <div
        className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center transition-[opacity,transform] duration-500 ease-out [text-shadow:0_1px_12px_rgb(0_0_0/0.65)]"
        style={{ opacity: open && !arriving ? 1 : 0, transform: open ? undefined : "translateY(10px)" }}
      >
        <LoadingRing value={shown} complete={ready} label="Entering the exhibition" className="size-36 shrink-0" />
        <p className="mt-7 max-w-3xl text-balance font-display text-h1 text-on-image">{s.title}</p>
        <p className="mt-3 min-h-[1.5em] text-body-sm text-on-image/85">{line}</p>
      </div>
      {!ready ? (
        <button
          type="button"
          onClick={stepOut}
          aria-label="Exit exhibition"
          className="absolute right-4 top-4 flex min-h-11 items-center gap-2 rounded-full border border-on-image/20 bg-ink/65 px-4 text-body-sm text-on-image transition-colors hover:bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-image"
        >
          <X className="size-4" aria-hidden />
          Exit
        </button>
      ) : null}
    </div>
  );
}
