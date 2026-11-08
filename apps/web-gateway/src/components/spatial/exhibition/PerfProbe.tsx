"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { isPerfProbeEnabled, summarizeFrames, type FrameSummary } from "./perf-stats";

const MAX_FRAMES = 600;

export type PerfSnapshot = FrameSummary & { drawCalls: number; triangles: number; programs: number; textures: number; geometries: number; lights: number };

declare global {
  interface Window { __atelierPerf?: { reset(): void; snapshot(): PerfSnapshot } }
}

/** Opt-in (`?perf=1`) frame-time and renderer counters for profiling the live viewer; renders nothing. */
export function PerfProbe() {
  const [enabled] = useState(() => typeof window !== "undefined" && isPerfProbeEnabled(window.location.search));
  return enabled ? <ActivePerfProbe /> : null;
}

function ActivePerfProbe() {
  const { gl, scene } = useThree();
  const deltas = useRef<number[]>([]);
  useFrame((_, delta) => {
    deltas.current.push(delta * 1000);
    if (deltas.current.length > MAX_FRAMES) deltas.current.shift();
  });
  useEffect(() => {
    window.__atelierPerf = {
      reset: () => { deltas.current = []; },
      snapshot: () => {
        let lights = 0;
        scene.traverse((object) => { if ((object as { isLight?: boolean }).isLight) lights += 1; });
        return {
          ...summarizeFrames(deltas.current),
          drawCalls: gl.info.render.calls,
          triangles: gl.info.render.triangles,
          programs: gl.info.programs?.length ?? 0,
          textures: gl.info.memory.textures,
          geometries: gl.info.memory.geometries,
          lights,
        };
      },
    };
    return () => { delete window.__atelierPerf; };
  }, [gl, scene]);
  return null;
}
