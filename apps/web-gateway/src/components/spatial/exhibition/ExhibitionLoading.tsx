"use client";

import { Component, useRef, useSyncExternalStore, type ReactNode } from "react";
import { entryStore } from "@/lib/entry/entry-store";
import { useFrame } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { Box, Check, X } from "lucide-react";
import { countFatalLoadErrors, loadingMessage } from "./viewer-input";

/** Mounted inside the scene's Suspense boundary, after room geometry commits. */
export function SceneReady({ onReady, errorBaseline = 0, dataReady = true, requireAllImages = false }: { onReady: () => void; errorBaseline?: number; dataReady?: boolean; requireAllImages?: boolean }) {
  const frames = useRef(0);
  const notified = useRef(false);
  useFrame(() => {
    const { active, errors } = useProgress.getState();
    if (!dataReady || active || (requireAllImages ? errors.length : countFatalLoadErrors(errors)) > errorBaseline) { frames.current = 0; return; }
    // Allow artwork effects to finish and textures to upload before revealing the canvas.
    if (++frames.current >= 8 && !notified.current) { notified.current = true; onReady(); }
  });
  return null;
}

export function ExhibitionLoading({ title, complete, onExit, errorBaseline = 0, failed: renderFailed = false, requireAllImages = false }: { title: string; complete: boolean; onExit: () => void; errorBaseline?: number; failed?: boolean; requireAllImages?: boolean }) {
  const { active, progress, errors, loaded, total } = useProgress();
  const entering = useSyncExternalStore(entryStore.subscribe, () => entryStore.getSnapshot().active, () => false);
  const highest = useRef(0);
  highest.current = Math.max(highest.current, Math.min(99, progress));
  const value = complete ? 100 : highest.current;
  const failed = renderFailed || (requireAllImages ? errors.length : countFatalLoadErrors(errors)) > errorBaseline;
  // During a walk-in the entry picture is the loading screen (see EntryThreshold); this card is only for a direct visit or a failure.
  if (entering && !failed) return null;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-hidden bg-[#11151c] text-white" aria-busy={!complete}>
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[440px] w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-100/5 blur-3xl" />
      <button onClick={onExit} aria-label="Exit exhibition" className="absolute right-5 top-5 rounded-full border border-white/15 p-2 text-white/60 hover:text-white"><X className="size-4" /></button>
      <div className="relative flex max-w-sm flex-col items-center px-6 text-center">
        <span className="mb-9 text-[10px] font-medium uppercase tracking-[0.35em] text-white/40">Atelier · Exhibition</span>
        <div className="relative size-32" role="progressbar" aria-label="Loading exhibition" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
          <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r="53" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="2" />
            <circle cx="60" cy="60" r="53" fill="none" stroke="#dfc8a1" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={333} strokeDashoffset={333 * (1 - value / 100)} className="transition-all duration-500 ease-out motion-reduce:transition-none" />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">{complete ? <Check className="size-9 text-[#dfc8a1]" /> : <Box className="size-9 text-[#dfc8a1]" strokeWidth={1} />}</div>
        </div>
        <h2 className="mt-8 font-display text-2xl">{title}</h2>
        <p role="status" className="mt-3 text-sm text-white/55">{loadingMessage({ failed, complete, active, loaded, total })}</p>
        {failed ? <button onClick={() => window.location.reload()} className="mt-6 rounded-full border border-white/25 px-5 py-2 text-sm hover:bg-white/10">Try again</button> : <div aria-hidden className="mt-7 flex gap-2">{[20, 55, 85].map((step) => <span key={step} className={`h-1 w-8 rounded-full transition-colors ${value >= step ? "bg-[#dfc8a1]" : "bg-white/10"}`} />)}</div>}
      </div>
    </div>
  );
}


export class ExhibitionLoadBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}
