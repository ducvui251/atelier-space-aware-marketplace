"use client";

import { Canvas } from "@react-three/fiber";
import { Component, useEffect, useState, type ReactNode } from "react";
import { WebGLRenderer } from "three";

interface SpatialCanvasProps {
  children: ReactNode;
  cameraPosition?: [number, number, number];
}

export function SpatialCanvas({ children, cameraPosition = [0, 1.6, 4] }: SpatialCanvasProps) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  useEffect(() => {
    if (!canvas) return;
    const handleLoss = (event: Event) => { event.preventDefault(); setContextLost(true); };
    canvas.addEventListener("webglcontextlost", handleLoss);
    return () => canvas.removeEventListener("webglcontextlost", handleLoss);
  }, [canvas]);
  if (contextLost) return <GraphicsRecovery />;
  return (
    <GraphicsBoundary>
    <Canvas
      // Shadows disabled: the directional light + room-scale geometry were
      // producing broken, floating shadow polygons instead of a soft drop
      // shadow (visible in both the builder and the public viewer).
      // Diagnosing the shadow-camera frustum wasn't worth it for a gallery
      // scene where wall/floor lighting alone already reads as flat and
      // clean — enough for the editor and public viewer.
      // Render at the display's pixel ratio (capped at 2): at 1 a Retina/HiDPI screen stretches the canvas and everything looks soft.
      dpr={[1, 2]}
      gl={(defaults) => {
        const context = (defaults.canvas as HTMLCanvasElement).getContext("webgl2", { antialias: false, powerPreference: "low-power", alpha: true });
        if (!context) throw new Error("WebGL context unavailable");
        return new WebGLRenderer({ ...defaults, context, antialias: false, powerPreference: "low-power" });
      }}
      onCreated={({ gl }) => setCanvas(gl.domElement)}
      camera={{ position: cameraPosition, fov: 60, near: 0.1, far: 100 }}
    >
      {children}
    </Canvas>
    </GraphicsBoundary>
  );
}

function GraphicsRecovery() {
  return <div role="alert" className="flex h-full min-h-48 flex-col items-center justify-center gap-3 bg-slate-950 p-6 text-center text-white">
    <p className="text-sm">The browser could not start the 3D viewer. Reload to restore graphics.</p>
    <button type="button" onClick={() => window.location.reload()} className="rounded-md bg-white px-4 py-2 text-sm font-medium text-slate-900">Reload viewer</button>
  </div>;
}

class GraphicsBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(error: unknown) {
    if (!(error instanceof Error) || !/WebGL.*context|context.*lost/i.test(error.message)) throw error;
    return { failed: true };
  }
  render() { return this.state.failed ? <GraphicsRecovery /> : this.props.children; }
}
