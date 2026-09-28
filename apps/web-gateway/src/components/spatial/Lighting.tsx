"use client";

import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID } from "@atelier/contracts";
import type { ExhibitionSceneStyle } from "@atelier/contracts";
import { resolveSceneStyle } from "./scene-style";

export function Lighting({ templateId = EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, style }: { templateId?: string; style?: ExhibitionSceneStyle }) {
  const sceneStyle = resolveSceneStyle(style, templateId);

  return (
    <>
      <ambientLight intensity={sceneStyle.ambientLightIntensity} color={sceneStyle.lightColor} />
      <directionalLight
        position={[4, 8, 4]}
        intensity={sceneStyle.directionalLightIntensity}
        color={sceneStyle.lightColor}
      />
    </>
  );
}
