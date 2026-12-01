import type { ExhibitionDecorationKind } from "@atelier/contracts";

/** The props an artist can place. `file` is a model in public/pre-made-models/decor. */
export const DECORATION_CATALOG: Record<ExhibitionDecorationKind, { name: string; file: string; scale: number; preview: string }> = {
  angel: { name: "Angel statue", file: "angel.glb", scale: 0.25, preview: "/pre-made-models/decor/angel.png" },
  bench: { name: "Bench", file: "bench.glb", scale: 0.7, preview: "/pre-made-models/decor/bench.png" },
  "floor-lamp": { name: "Floor lamp", file: "floor-lamp.glb", scale: 1, preview: "/pre-made-models/decor/floor-lamp.png" },
  monstera: { name: "Monstera", file: "monstera.glb", scale: 1, preview: "/pre-made-models/decor/monstera.png" },
};
