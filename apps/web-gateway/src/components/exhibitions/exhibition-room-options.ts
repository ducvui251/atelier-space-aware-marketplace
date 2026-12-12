import { NEW_PREMADE_GALLERY_MODELS, resolveViewerSpawn, type ExhibitionSceneDocument, type ExhibitionRoomTemplateId } from "@atelier/contracts";

/** A free-standing prop (public/pre-made-models/decor/<file>) placed on the floor, in the room's centered frame. */
export interface DecorItem {
  file: string;
  position: readonly [number, number];
  scale: number;
  rotationY?: number;
}

interface ExhibitionRoomOption {
  id: ExhibitionRoomTemplateId;
  name: string;
  description: string;
  swatches: readonly [string, string, string];
  modelFile?: string;
  modelScale?: number;
  modelOrigin?: readonly [number, number, number];
  preserveModelContent?: boolean;
  hiddenModelNodes?: readonly string[];
  unlitModelMaterials?: readonly string[];
  viewerSpawnPosition?: readonly [number, number];
  viewerSpawnYaw?: number;
  decor?: readonly DecorItem[];
  thumbnailFile?: string;
  dimensionsMeters?: readonly [number, number, number];
  placementWallHeightMeters?: number;
  placementSurfaces?: readonly PlacementSurface[];
  placementRadiusMeters?: readonly [number, number];
}

interface PlacementSurface {
  center: readonly [number, number];
  width: number;
  axis: "x" | "z";
  angleRadians?: number;
  normal: readonly [number, number];
}

// Chords follow the two rotunda walls; omit the openings into the corridor.
// ponytail: 40 chords approximate each curve; increase segments for finer snapping.
const RICHARDS_ROTUNDA_SURFACES = [-8.802, 12.377].flatMap((centerX, room) =>
  Array.from({ length: 40 }, (_, index) => {
    const angle = index * Math.PI / 20;
    if (room === 0 ? Math.cos(angle) > 0.96 : Math.cos(angle) < -0.96) return [];
    if (room === 0 ? [7, 8, 9].includes(index) : [0, 1, 11, 12, 13, 39].includes(index)) return [];
    const radius = room === 0 ? 3.94 : 3.93;
    return [{
      center: [centerX - 1.8462 + radius * Math.cos(angle), (room === 0 ? -1.4028 : -1.4207) + radius * Math.sin(angle)] as const,
      width: 2 * radius * Math.sin(Math.PI / 40),
      axis: "x" as const,
      angleRadians: angle + Math.PI / 2,
      normal: [-Math.cos(angle), -Math.sin(angle)] as const,
    }];
  }).flat(),
);

const COMPACT_GALLERY_SURFACES = [
  { center: [-14.92, -0.02], width: 29.05, axis: "z", normal: [1, 0] },
  { center: [14.93, -0.02], width: 29.05, axis: "z", normal: [-1, 0] },
  { center: [-8.02, 14.92], width: 13.02, axis: "x", normal: [0, -1] },
  { center: [8.08, 14.91], width: 13.02, axis: "x", normal: [0, -1] },
  { center: [-8.02, -14.93], width: 13.02, axis: "x", normal: [0, 1] },
  { center: [8.08, -14.93], width: 13.02, axis: "x", normal: [0, 1] },
] as const satisfies readonly PlacementSurface[];

const OPEN_GALLERY_SURFACES = [
  { center: [-14.96, 0], width: 59.04, axis: "z", normal: [1, 0] },
  { center: [14.97, 0], width: 59.04, axis: "z", normal: [-1, 0] },
  { center: [7.90, -29.94], width: 13.12, axis: "x", normal: [0, 1] },
  { center: [-8.06, -29.94], width: 13.12, axis: "x", normal: [0, 1] },
  { center: [-7.93, 29.95], width: 13.03, axis: "x", normal: [0, -1] },
  { center: [7.85, 29.95], width: 13.03, axis: "x", normal: [0, -1] },
] as const satisfies readonly PlacementSurface[];

const PARTITION_GALLERY_SURFACES = [
  ...OPEN_GALLERY_SURFACES,
  { center: [-6.32, -14.84], width: 14.27, axis: "z", normal: [-1, 0] },
  { center: [-6.32, 15.01], width: 14.27, axis: "z", normal: [-1, 0] },
  { center: [5.67, -14.84], width: 14.27, axis: "z", normal: [-1, 0] },
  { center: [5.66, 15.01], width: 14.27, axis: "z", normal: [-1, 0] },
  { center: [-5.67, -14.84], width: 14.27, axis: "z", normal: [1, 0] },
  { center: [-5.67, 15.01], width: 14.27, axis: "z", normal: [1, 0] },
  { center: [6.34, -14.84], width: 14.27, axis: "z", normal: [1, 0] },
  { center: [6.34, 15.01], width: 14.27, axis: "z", normal: [1, 0] },
  { center: [0, -2.34], width: 8, axis: "x", normal: [0, 1] },
  { center: [0, -2.66], width: 8, axis: "x", normal: [0, -1] },
] as const satisfies readonly PlacementSurface[];

const SKYLIGHT_GALLERY_SURFACES = [
  { center: [-8.99, 15.1], width: 2.8, axis: "z", normal: [1, 0] },
  { center: [-8.99, 8], width: 4.6, axis: "z", normal: [1, 0] },
  { center: [-8.99, 0], width: 4.6, axis: "z", normal: [1, 0] },
  { center: [-8.99, -8], width: 4.6, axis: "z", normal: [1, 0] },
  { center: [-8.99, -15.1], width: 2.8, axis: "z", normal: [1, 0] },
  { center: [8.99, 12.75], width: 7, axis: "z", normal: [-1, 0] },
  { center: [8.99, 4.25], width: 7, axis: "z", normal: [-1, 0] },
  { center: [8.99, -4.25], width: 7, axis: "z", normal: [-1, 0] },
  { center: [8.99, -12.75], width: 7, axis: "z", normal: [-1, 0] },
  { center: [-5.2, 16.99], width: 6, axis: "x", normal: [0, -1] },
  { center: [5.2, 16.99], width: 6, axis: "x", normal: [0, -1] },
  { center: [-4.3, -16.99], width: 7.8, axis: "x", normal: [0, 1] },
  { center: [2.9, -16.99], width: 4.2, axis: "x", normal: [0, 1] },
  { center: [0, -2.34], width: 8, axis: "x", normal: [0, 1] },
  { center: [0, -2.66], width: 8, axis: "x", normal: [0, -1] },
] as const satisfies readonly PlacementSurface[];

const MODERN_ENTRY_SURFACES = [
  { center: [-10, -13.7], width: 4.6, axis: "z", normal: [1, 0] },
  { center: [-10, -4.8], width: 6, axis: "z", normal: [1, 0] },
  { center: [-10, 4.8], width: 6, axis: "z", normal: [1, 0] },
  { center: [-10, 13.7], width: 4.6, axis: "z", normal: [1, 0] },
  { center: [10, -13.7], width: 4.6, axis: "z", normal: [-1, 0] },
  { center: [10, -4.8], width: 6, axis: "z", normal: [-1, 0] },
  { center: [10, 4.8], width: 6, axis: "z", normal: [-1, 0] },
  { center: [10, 13.7], width: 4.6, axis: "z", normal: [-1, 0] },
  { center: [0, -16], width: 20, axis: "x", normal: [0, 1] },
  { center: [0, 16], width: 20, axis: "x", normal: [0, -1] },
] as const satisfies readonly PlacementSurface[];

const WOOD_SKYLIGHT_SURFACES = [
  { center: [-3, 0.04], width: 12, axis: "z", normal: [1, 0] },
  { center: [3, 0.04], width: 12, axis: "z", normal: [-1, 0] },
  { center: [0, 6.05], width: 6, axis: "x", normal: [0, -1] },
  { center: [0, -5.95], width: 6, axis: "x", normal: [0, 1] },
] as const satisfies readonly PlacementSurface[];

const VR_MODERN_SURFACES = [
  { center: [-5.56, 0], width: 24.3, axis: "z", normal: [1, 0] },
  { center: [5.3, 0], width: 24.3, axis: "z", normal: [-1, 0] },
  { center: [-0.13, -12.41], width: 10.5, axis: "x", normal: [0, 1] },
  { center: [-0.13, 12.41], width: 10.5, axis: "x", normal: [0, -1] },
] as const satisfies readonly PlacementSurface[];

const NEW_GALLERY_OPTIONS: ExhibitionRoomOption[] = [
  ...NEW_PREMADE_GALLERY_MODELS.map((model): ExhibitionRoomOption => ({
    ...model,
    preserveModelContent: true,
    swatches: ["bg-amber-900", "bg-stone-200", "bg-rose-950"],
  })),
  { id: "gallery-3-fitz-favourites", name: "Gallery 3 - Fitz Favourites", description: "The Fitzwilliam Museum gallery. Blank artwork slots by default; enable the original collection for a curated exhibition. Fitzwilliam Museum, CC BY 4.0.", swatches: ["bg-rose-950", "bg-amber-600", "bg-amber-100"], modelFile: "gallery-3-fitz-favourites.glb", thumbnailFile: "gallery-3-fitz-favourites.png", modelScale: 0.0254, preserveModelContent: true, dimensionsMeters: [21.26, 6.67, 12.34], viewerSpawnPosition: [0, 2.5] },
  { id: "the-picture-gallery", name: "The Picture Gallery", description: "The Hallwyl Museum picture gallery. Blank artwork slots by default; enable the original collection for a curated exhibition. Hallwyl Museum, CC BY 4.0.", swatches: ["bg-amber-800", "bg-amber-200", "bg-stone-700"], modelFile: "the-picture-gallery.glb", thumbnailFile: "the-picture-gallery.png", modelScale: 20, modelOrigin: [0.081597193, 0.347876598, -0.305398758], preserveModelContent: true, dimensionsMeters: [7.4, 4.52, 15.78], viewerSpawnPosition: [1.5, 2.5] },
  { id: "vr-gallery-house-baked", name: "VR Gallery House - Baked", description: "A baked-lit gallery house with fourteen fixed painting slots. Elin, CC BY 4.0.", swatches: ["bg-amber-100", "bg-orange-900", "bg-stone-200"], modelFile: "vr-gallery-house-baked.glb", thumbnailFile: "vr-gallery-house-baked.png", modelOrigin: [-0.79666, -0.45, -4.15988], preserveModelContent: true, dimensionsMeters: [13.76, 4.93, 16.88], viewerSpawnPosition: [0.8, 4.5] },
  { id: "art-gallery", name: "Art Gallery", description: "A modern skylit gallery with bare display walls. Zeps3D, CC BY 4.0.", swatches: ["bg-stone-100", "bg-stone-500", "bg-zinc-800"], modelFile: "art-gallery.glb", thumbnailFile: "art-gallery.png", modelOrigin: [5.26468456, -0.062, 0.03083396], preserveModelContent: true, dimensionsMeters: [30.6, 6.48, 15.12], placementWallHeightMeters: 4.2, placementSurfaces: [{ center: [-5.2, -7.32], width: 19.8, axis: "x", normal: [0, 1] }, { center: [-5.2, 7.26], width: 19.8, axis: "x", normal: [0, -1] }, { center: [-15.12, 0], width: 14.5, axis: "z", normal: [1, 0] }], viewerSpawnPosition: [0, 2.5] },
  { id: "sbhs-art-gallery", name: "SBHS Art Gallery", description: "A school art gallery with blank artwork slots by default. WV_ArtDev / WorldViz, CC BY-NC-ND 4.0.", swatches: ["bg-stone-200", "bg-amber-700", "bg-zinc-900"], modelFile: "sbhs-art-gallery.glb", thumbnailFile: "sbhs-art-gallery.png", preserveModelContent: true, dimensionsMeters: [40.69, 6.7, 29.31], viewerSpawnPosition: [5, 5] },
];

const ALL_EXHIBITION_ROOM_OPTIONS: ExhibitionRoomOption[] = [
  ...NEW_GALLERY_OPTIONS,
  {
    id: "white-cube",
    name: "White Cube",
    description: "Clean white walls with a pale stone floor.",
    swatches: ["bg-stone-50", "bg-stone-200", "bg-stone-300"],
  },
  {
    id: "warm-gallery",
    name: "Warm Gallery",
    description: "Soft plaster walls and a warm oak floor.",
    swatches: ["bg-amber-100", "bg-amber-800", "bg-orange-50"],
  },
  {
    id: "black-box",
    name: "Black Box",
    description: "Charcoal walls, dark flooring, and gallery track lights.",
    swatches: ["bg-zinc-800", "bg-zinc-950", "bg-zinc-700"],
  },
  {
    id: "industrial-gallery",
    name: "Industrial Gallery",
    description: "White gallery walls, a concrete finish, exposed beams, and a grid window.",
    swatches: ["bg-stone-100", "bg-stone-400", "bg-zinc-500"],
  },
  {
    id: "art-gallery-two-room",
    name: "Open Gallery · Classic",
    description: "A long, open gallery with clean walls and a neutral finish.",
    swatches: ["bg-stone-50", "bg-amber-100", "bg-stone-200"],
    dimensionsMeters: [30.07, 6.35, 60.08],
    placementSurfaces: OPEN_GALLERY_SURFACES,
  },
  {
    id: "art-gallery-single-room",
    name: "Compact Gallery · Classic",
    description: "A compact square gallery with uncluttered display walls.",
    swatches: ["bg-stone-50", "bg-stone-200", "bg-stone-300"],
    dimensionsMeters: [30.04, 6.35, 30.03],
    placementSurfaces: COMPACT_GALLERY_SURFACES,
  },
  {
    id: "space-gallery-classroom",
    name: "Partition Gallery · Classic",
    description: "A long gallery with freestanding display partitions.",
    swatches: ["bg-slate-100", "bg-blue-200", "bg-slate-300"],
    dimensionsMeters: [30.07, 6.35, 60.08],
    placementSurfaces: PARTITION_GALLERY_SURFACES,
  },
  {
    id: "moon-landing-hall",
    name: "Open Gallery · Dark",
    description: "An open gallery with charcoal walls and low contrast trim.",
    swatches: ["bg-slate-100", "bg-indigo-900", "bg-slate-300"],
    dimensionsMeters: [30.07, 6.35, 60.08],
    placementSurfaces: OPEN_GALLERY_SURFACES,
  },
  {
    id: "museum-conservation-studio",
    name: "Partition Gallery · Dark",
    description: "A partitioned gallery with a dark exhibition finish.",
    swatches: ["bg-stone-100", "bg-emerald-100", "bg-stone-300"],
    dimensionsMeters: [30.07, 6.35, 60.08],
    placementSurfaces: PARTITION_GALLERY_SURFACES,
  },
  {
    id: "aquarium-gallery",
    name: "Skylight Gallery",
    description: "A simple exhibition hall with a high roof and skylight framing.",
    swatches: ["bg-cyan-100", "bg-blue-500", "bg-slate-800"],
    modelFile: "skylight-gallery.glb",
    thumbnailFile: "skylight-gallery.png",
    dimensionsMeters: [18.6, 7.85, 34.6],
    placementSurfaces: SKYLIGHT_GALLERY_SURFACES,
  },
  {
    id: "office-lobby-model",
    name: "Rotunda Gallery · Classic",
    description: "A circular gallery with an open central foyer and curved display walls.",
    swatches: ["bg-slate-100", "bg-blue-100", "bg-slate-400"],
    dimensionsMeters: [29.37, 10.54, 30.72],
    placementRadiusMeters: [14.68, 15.36],
  },
  {
    id: "hotel-lobby-model",
    name: "Modern Entry Gallery",
    description: "A tall, clean-lined entrance hall with a skylit ceiling structure.",
    swatches: ["bg-amber-50", "bg-amber-200", "bg-stone-400"],
    modelFile: "modern-entry-gallery.glb",
    thumbnailFile: "modern-entry-gallery.png",
    dimensionsMeters: [21, 11.1, 33],
    placementSurfaces: MODERN_ENTRY_SURFACES,
  },
  {
    id: "covered-market-hall",
    name: "Rotunda Gallery · Dark",
    description: "A circular gallery with a dark, restrained exhibition finish.",
    swatches: ["bg-amber-100", "bg-stone-300", "bg-orange-900"],
    modelFile: "rotunda-gallery-dark.glb",
    thumbnailFile: "rotunda-gallery-dark.png",
    dimensionsMeters: [31.24, 10.56, 31.24],
    placementRadiusMeters: [14.34, 14.34],
  },
  {
    id: "modern-showroom",
    name: "Compact Gallery · Dark",
    description: "A compact square gallery with dark walls and clean surfaces.",
    swatches: ["bg-slate-100", "bg-sky-200", "bg-slate-300"],
    dimensionsMeters: [30.04, 6.35, 30.03],
    placementSurfaces: COMPACT_GALLERY_SURFACES,
  },
  {
    id: "vr-modern-gallery-room",
    name: "VR Modern Gallery Room",
    description: "A baked-lit gallery with a skylit ceiling. Model by Maxim Mavrichev under CC Attribution.",
    swatches: ["bg-stone-100", "bg-slate-200", "bg-slate-400"],
    modelFile: "vr-modern-gallery-decorated.glb",
    thumbnailFile: "vr-modern-gallery-decorated.png",
    dimensionsMeters: [12.94, 8.25, 24.9],
    placementWallHeightMeters: 5.98,
    placementSurfaces: VR_MODERN_SURFACES,
  },
  {
    id: "vr-modern-gallery-decorated",
    name: "VR Modern Gallery · Decorated",
    description: "The VR Modern Gallery Room furnished with plants, benches, marble statues and floor lamps. Props credited in models.json.",
    swatches: ["bg-stone-100", "bg-emerald-200", "bg-slate-400"],
    modelFile: "vr-modern-gallery-decorated.glb",
    thumbnailFile: "vr-modern-gallery-decorated.png",
    dimensionsMeters: [12.94, 8.25, 24.9],
    placementWallHeightMeters: 5.98,
    placementSurfaces: VR_MODERN_SURFACES,
    decor: [
      // The room's baked benches run down the middle (x≈-0.2, z≈-6/0/6) and its side walls are for paintings, so props stay at the ends and in the aisles.
      { file: "angel.glb", position: [-0.13, -11.2], scale: 0.25 },
      { file: "angel.glb", position: [-0.13, 11.2], scale: 0.25, rotationY: Math.PI },
      { file: "monstera.glb", position: [-4.4, -11], scale: 1 },
      { file: "monstera.glb", position: [4.2, -11], scale: 1 },
      { file: "monstera.glb", position: [-4.4, 11], scale: 1 },
      { file: "monstera.glb", position: [4.2, 11], scale: 1 },
      { file: "bench.glb", position: [-2.6, -9], scale: 0.7 },
      { file: "bench.glb", position: [2.4, 9], scale: 0.7 },
      { file: "floor-lamp.glb", position: [-2.6, -3], scale: 1 },
      { file: "floor-lamp.glb", position: [2.4, -3], scale: 1 },
      { file: "floor-lamp.glb", position: [-2.6, 3], scale: 1 },
      { file: "floor-lamp.glb", position: [2.4, 3], scale: 1 },
    ],
  },
  {
    id: "wood-skylight-gallery",
    name: "Wood Skylight Gallery",
    description: "A warm 6 × 12 m hall with a wooden floor and a skylit ceiling grid. Model by Loïc Norgeot under CC Attribution.",
    swatches: ["bg-amber-100", "bg-amber-800", "bg-stone-200"],
    modelFile: "wood-skylight-gallery.glb",
    thumbnailFile: "wood-skylight-gallery.png",
    dimensionsMeters: [6, 3.29, 12.08],
    placementWallHeightMeters: 2.95,
    placementSurfaces: WOOD_SKYLIGHT_SURFACES,
    decor: [
      { file: "angel.glb", position: [0, 5.3], scale: 0.25, rotationY: Math.PI },
      { file: "monstera.glb", position: [-2.3, 5.2], scale: 1 },
      { file: "monstera.glb", position: [2.3, 5.2], scale: 1 },
      // The viewer always spawns the visitor at (0, 2.5), so keep that spot clear.
      { file: "bench.glb", position: [0, -0.2], scale: 0.7 },
      { file: "bench.glb", position: [0, -2.6], scale: 0.7 },
    ],
  },
  {
    id: "richards-art-gallery",
    name: "Richard's Art Gallery",
    viewerSpawnPosition: [0, -1.5],
    description: "Two circular galleries joined by a corridor, with clean display walls. By shinymagic, CC BY 4.0.",
    swatches: ["bg-stone-100", "bg-stone-200", "bg-amber-50"],
    modelFile: "richards-art-gallery.glb",
    thumbnailFile: "richards-art-gallery.png",
    dimensionsMeters: [29.36, 4.66, 11.04],
    placementWallHeightMeters: 2.6,
    placementSurfaces: [
      ...RICHARDS_ROTUNDA_SURFACES,
      { center: [-0.057, -0.582], width: 12.8, axis: "x", normal: [0, -1] },
      { center: [-0.034, -2.35], width: 12.7, axis: "x", normal: [0, 1] },
    ],
  },
] satisfies readonly ExhibitionRoomOption[];

/** No longer offered for new rooms; exhibitions that already use one still resolve it by id. */
const RETIRED_ROOM_IDS = new Set<string>(["abandoned-vr-gallery", "hotel-lobby-model", "vr-gallery-04-underground"]);

export const EXHIBITION_ROOM_OPTIONS = ALL_EXHIBITION_ROOM_OPTIONS.filter(({ id }) => !RETIRED_ROOM_IDS.has(id) && (
  NEW_GALLERY_OPTIONS.some((option) => option.id === id) || id === "covered-market-hall" || id === "aquarium-gallery" || id === "richards-art-gallery" || id === "vr-modern-gallery-decorated" || id === "wood-skylight-gallery"),
);

export function getExhibitionRoomName(templateId: string) {
  return ALL_EXHIBITION_ROOM_OPTIONS.find((option) => option.id === templateId)?.name ?? "White Cube";
}

export function getExhibitionRoomOption(templateId?: string) {
  return ALL_EXHIBITION_ROOM_OPTIONS.find((option) => option.id === templateId);
}

export function getExhibitionViewerSpawn(scene: ExhibitionSceneDocument, templateId?: string) {
  const option = getExhibitionRoomOption(templateId);
  const position = option?.viewerSpawnPosition;
  return resolveViewerSpawn(!scene.viewerSpawn && position ? {
    ...scene,
    viewerSpawn: { levelId: scene.activeLevelId, position: [...position] as [number, number], ...(option?.viewerSpawnYaw !== undefined ? { cameraYaw: option.viewerSpawnYaw } : {}) },
  } : scene);
}
