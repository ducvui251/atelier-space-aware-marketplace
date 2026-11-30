/** Normalization shared by canvas-slot generation and the premade room renderer.
 * Origins are in scaled glTF coordinates; dimensions describe the usable gallery.
 */
export const NEW_PREMADE_GALLERY_MODELS = [
  {
    id: "vr-gallery-round-baked", name: "Round Gallery",
    description: "A circular gallery with timber arches, baked lighting and twelve framed artwork positions.",
    modelFile: "vr_gallery_round_baked.glb", thumbnailFile: "vr-gallery-round-baked.png",
    modelScale: 1, modelOrigin: [-0.00135, 0, 0.00154],
    dimensionsMeters: [17.18, 7.8, 17.2], viewerSpawnPosition: [0, 3], viewerSpawnYaw: 0,
  },
  {
    id: "abandoned-vr-gallery", name: "Abandoned Gallery",
    description: "An industrial gallery with weathered white walls, tall windows and open display space.",
    modelFile: "abandoned_vr_gallery.glb", thumbnailFile: "abandoned-vr-gallery.png",
    modelScale: 1, modelOrigin: [4.86862, 0, -7.45121],
    dimensionsMeters: [9.8628, 5.024, 15.1015], viewerSpawnPosition: [0, 3], viewerSpawnYaw: 0,
  },
  {
    id: "hallwyl-museum-first-floor", name: "Hallwyl Museum - First Floor",
    description: "Connected historic museum rooms with ornate furnishings and over one hundred blank artwork positions.",
    modelFile: "the_hallwyl_museum_1st_floor_combined.glb", thumbnailFile: "hallwyl-museum-first-floor.png",
    modelScale: 1, modelOrigin: [0.76541, 4.5, 7.9752],
    dimensionsMeters: [25.303, 5.962, 31.115], viewerSpawnPosition: [0.43, 11.38], viewerSpawnYaw: 0,
    hiddenModelNodes: ["Floor_Plan", "Floor_Plan_0"],
  },
  {
    id: "the-morning-room", name: "The Morning Room",
    description: "A furnished historic room with red walls, gold frames and twenty blank artwork positions.",
    modelFile: "the_morning_room.glb", thumbnailFile: "the-morning-room.png",
    modelScale: 1, modelOrigin: [0.084395, 0.133111, 0.125671],
    dimensionsMeters: [9.493, 5.091, 8.847], viewerSpawnPosition: [-0.08, 0.67], viewerSpawnYaw: 0,
  },
  {
    id: "the-smoking-room", name: "The Smoking Room",
    description: "A warm wood-panelled room with antique furniture and twenty-seven blank artwork positions.",
    modelFile: "the_smoking_room.glb", thumbnailFile: "the-smoking-room.png",
    modelScale: 1, modelOrigin: [-0.281046, 0.115789, 0.017993],
    dimensionsMeters: [7.092, 4.709, 4.892], viewerSpawnPosition: [0, 0], viewerSpawnYaw: -Math.PI / 2,
  },
  {
    id: "vr-gallery-04-underground", name: "Underground Gallery",
    description: "An underground exhibition space with benches, graphic walls and two large artwork positions.",
    modelFile: "vr-gallery-04-underground.glb", thumbnailFile: "vr-gallery-04-underground.png",
    modelScale: 0.5, modelOrigin: [-86.257614, 0, 151.153458],
    dimensionsMeters: [7.5, 5.1, 10], viewerSpawnPosition: [1.4, -3.3], viewerSpawnYaw: Math.PI,
    unlitModelMaterials: ["Паркет - 01", "Паркет - 02", "Обшивка - Темная"],
  },
  {
    id: "vr-gallery-product-painting", name: "Vaulted Painting Gallery",
    description: "A long barrel-vaulted hall with timber floors, benches, baked daylight and twelve framed artwork positions.",
    modelFile: "vr_gallery_product_painting.glb", thumbnailFile: "vr-gallery-product-painting.png",
    modelScale: 1.4, modelOrigin: [0.009492, -2.87, -0.002660],
    dimensionsMeters: [11.4184, 4.3694, 5.2144], viewerSpawnPosition: [-4.6, 0], viewerSpawnYaw: -Math.PI / 2,
  },
  {
    id: "vr-gallery-japanese-garden", name: "Japanese Garden Gallery",
    description: "A circular pavilion around a courtyard garden with a cherry tree, torii gate and bamboo, with thirty-six artwork positions.",
    modelFile: "vr_gallery_japanese_garden.glb", thumbnailFile: "vr-gallery-japanese-garden.png",
    modelScale: 1, modelOrigin: [0, 0, 0],
    dimensionsMeters: [30.7208, 13.7374, 32.2773], viewerSpawnPosition: [0, 12.9], viewerSpawnYaw: 0,
  },
] as const;
