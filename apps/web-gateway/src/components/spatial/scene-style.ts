import type { ExhibitionSceneStyle, ExhibitionSurfaceMaterial } from "@atelier/contracts";

export const DEFAULT_SCENE_STYLE: ExhibitionSceneStyle = {
  wallColor: "#f5f3ee",
  floorColor: "#c9c2b4",
  ceilingColor: "#eae7df",
  environmentColor: "#bfc3c6",
  lightColor: "#fff4e6",
  wallMaterial: "matte",
  floorMaterial: "matte",
  ambientLightIntensity: 0.8,
  directionalLightIntensity: 1,
};

const ROOM_STYLES: Record<string, ExhibitionSceneStyle> = {
  "white-cube": DEFAULT_SCENE_STYLE,
  "warm-gallery": {
    wallColor: "#e8d7bd",
    floorColor: "#846a4b",
    ceilingColor: "#f4ead9",
    environmentColor: "#b9aa96",
    lightColor: "#ffe6bf",
    wallMaterial: "matte",
    floorMaterial: "matte",
    ambientLightIntensity: 0.7,
    directionalLightIntensity: 0.9,
  },
  "black-box": {
    wallColor: "#34363a",
    floorColor: "#242528",
    ceilingColor: "#17181b",
    environmentColor: "#17181b",
    lightColor: "#fff0d8",
    wallMaterial: "matte",
    floorMaterial: "matte",
    ambientLightIntensity: 0.28,
    directionalLightIntensity: 0.65,
  },
  "industrial-gallery": {
    wallColor: "#f4f4f2",
    floorColor: "#a6a6a2",
    ceilingColor: "#898b8e",
    environmentColor: "#50545a",
    lightColor: "#fff4e6",
    wallMaterial: "matte",
    floorMaterial: "matte",
    ambientLightIntensity: 0.8,
    directionalLightIntensity: 1.35,
  },
};

const FALLBACK_STYLE: ExhibitionSceneStyle = {
  ...DEFAULT_SCENE_STYLE,
};

const MATERIAL_PROPERTIES: Record<ExhibitionSurfaceMaterial, { roughness: number; metalness: number }> = {
  matte: { roughness: 0.92, metalness: 0 },
  satin: { roughness: 0.58, metalness: 0.04 },
  polished: { roughness: 0.24, metalness: 0.08 },
};

export function resolveSceneStyle(style?: ExhibitionSceneStyle, roomTemplateId?: string): ExhibitionSceneStyle {
  const defaults = ROOM_STYLES[roomTemplateId ?? "white-cube"] ?? FALLBACK_STYLE;
  return { ...defaults, ...style };
}

export function materialPropertiesFor(material: ExhibitionSurfaceMaterial) {
  return MATERIAL_PROPERTIES[material];
}
