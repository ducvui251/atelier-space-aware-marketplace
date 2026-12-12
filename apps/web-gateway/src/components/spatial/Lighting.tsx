"use client";

import { EXHIBITION_BUILDER_ROOM_TEMPLATE_ID } from "@atelier/contracts";
import type { ExhibitionSceneStyle } from "@atelier/contracts";
import { useContext } from "react";
import { resolveSceneStyle } from "./scene-style";
import { ShowroomContext } from "./showroom-lighting";

export function Lighting({ templateId = EXHIBITION_BUILDER_ROOM_TEMPLATE_ID, style }: { templateId?: string; style?: ExhibitionSceneStyle }) {
  const sceneStyle = resolveSceneStyle(style, templateId);

  // With the viewer's lights switched off, enough is left to walk by and to make out the paintings.
  const level = useContext(ShowroomContext)?.on === false ? 0.45 : 1;

  return (
    <>
      <ambientLight intensity={sceneStyle.ambientLightIntensity * level} color={sceneStyle.lightColor} />
      <directionalLight
        position={[4, 8, 4]}
        intensity={sceneStyle.directionalLightIntensity * level}
        color={sceneStyle.lightColor}
      />
    </>
  );
}
