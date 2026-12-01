import type { ExhibitionDecorationKind } from "@atelier/contracts";

/** A prop cut out of a premade gallery: already sized in metres, so it needs no scaling. */
const extracted = (id: string, name: string) => ({ name, file: `${id}.glb`, scale: 1, preview: `/pre-made-models/decor/${id}.png` });

/** The props an artist can place. `file` is a model in public/pre-made-models/decor. */
export const DECORATION_CATALOG: Record<ExhibitionDecorationKind, { name: string; file: string; scale: number; preview: string }> = {
  angel: { name: "Angel statue", file: "angel.glb", scale: 0.25, preview: "/pre-made-models/decor/angel.png" },
  bench: { name: "Bench", file: "bench.glb", scale: 0.7, preview: "/pre-made-models/decor/bench.png" },
  "floor-lamp": { name: "Floor lamp", file: "floor-lamp.glb", scale: 1, preview: "/pre-made-models/decor/floor-lamp.png" },
  monstera: { name: "Monstera", file: "monstera.glb", scale: 1, preview: "/pre-made-models/decor/monstera.png" },
  "david-statue": extracted("david-statue", "David statue"),
  "youth-statue": extracted("youth-statue", "Youth statue"),
  "venus-statue": extracted("venus-statue", "Venus statue"),
  "knot-sculpture": extracted("knot-sculpture", "Knot sculpture"),
  "arch-sculpture": extracted("arch-sculpture", "Arch sculpture"),
  "loop-sculpture": extracted("loop-sculpture", "Loop sculpture"),
  "slat-bench": extracted("slat-bench", "Wide bench"),
  "narrow-bench": extracted("narrow-bench", "Narrow bench"),
  "curved-bench": extracted("curved-bench", "Curved bench"),
  "oak-bench": extracted("oak-bench", "Oak bench"),
  "round-table": extracted("round-table", "Round table"),
  "plinth": extracted("plinth", "Plinth"),
  "bare-tree": extracted("bare-tree", "Bare tree"),
  "tall-fern": extracted("tall-fern", "Tall fern"),
  "leafy-bush": extracted("leafy-bush", "Leafy bush"),
  "planter-bowl": extracted("planter-bowl", "Planter bowl"),
  "white-vase": extracted("white-vase", "White vase"),
  "water-fountain": extracted("water-fountain", "Fountain"),
  "partition-wall": extracted("partition-wall", "Partition"),
  "double-doors": extracted("double-doors", "Double doors"),
  "glass-door": extracted("glass-door", "Glass door"),
  "wooden-door": extracted("wooden-door", "Wooden door"),
  "round-window-door": extracted("round-window-door", "Round door"),
  "window-frame": extracted("window-frame", "Window frame"),
  "blue-curtain": extracted("blue-curtain", "Curtain"),
  "radiator": extracted("radiator", "Radiator"),
};
