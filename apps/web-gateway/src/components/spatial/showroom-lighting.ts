"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, Vector4, type Material, type Object3D } from "three";
import type { GalleryArtworkSlot } from "@atelier/contracts";
import { artworkLightLayout } from "./exhibition/artwork-light-layout";

/** The viewer's light switch and one downlight per painting. Without a provider (the editor) rooms are left as they are. */
export const ShowroomContext = createContext<{ on: boolean; cones: ShowroomCone[] } | null>(null);

export interface ShowroomCone { origin: Vector3; direction: Vector3; cosOuter: number; cosInner: number; range: number }

/** How much of a room's baked light is left with the switch off: dim, but still walkable. */
export const ROOM_OFF_LEVEL = 0.22;
/** How much brighter a downlight's centre makes a baked wall. Low, so it never competes with the painting. */
const WASH_STRENGTH = 1.4;
const MAX_CONES = 32;

export function showroomCone(slot: GalleryArtworkSlot, elevation: number): ShowroomCone {
  const { position, target, angle } = artworkLightLayout(slot, elevation);
  const origin = position.clone().add(new Vector3(0, 0.4, 0));
  // Aimed above the centre, so the pool of light shows on the wall over the frame.
  const direction = target.clone().add(new Vector3(0, slot.height * 0.25, 0)).sub(origin);
  const distance = direction.length();
  return { origin, direction: direction.normalize(), cosOuter: Math.cos(angle), cosInner: Math.cos(angle * 0.35), range: distance + slot.height / 2 + 1.2 };
}

export function createShowroomUniforms() {
  const vectors = () => Array.from({ length: MAX_CONES }, () => new Vector4());
  return { showroomLevel: { value: 1 }, showroomCount: { value: 0 }, showroomOrigin: { value: vectors() }, showroomAim: { value: vectors() }, showroomInner: { value: new Array<number>(MAX_CONES).fill(1) } };
}

type ShowroomUniforms = ReturnType<typeof createShowroomUniforms>;

/** Baked rooms are unlit, so real lights do nothing to their walls: the downlights are added in the shader instead. */
const FRAGMENT_HEADER = `
uniform float showroomLevel;
uniform int showroomCount;
uniform vec4 showroomOrigin[${MAX_CONES}];
uniform vec4 showroomAim[${MAX_CONES}];
uniform float showroomInner[${MAX_CONES}];
varying vec3 vShowroomPosition;
`;
const FRAGMENT_BODY = `
{
  vec3 showroomNormal = normalize(cross(dFdx(vShowroomPosition), dFdy(vShowroomPosition)));
  float showroomWash = 0.0;
  for (int i = 0; i < ${MAX_CONES}; i++) {
    if (i >= showroomCount) break;
    vec3 ray = vShowroomPosition - showroomOrigin[i].xyz;
    float reach = length(ray);
    ray /= max(reach, 0.0001);
    float cone = smoothstep(showroomAim[i].w, showroomInner[i], dot(ray, showroomAim[i].xyz));
    float fade = 1.0 - smoothstep(showroomOrigin[i].w * 0.5, showroomOrigin[i].w, reach);
    showroomWash = max(showroomWash, cone * fade * clamp(abs(dot(showroomNormal, ray)) * 1.5, 0.0, 1.0));
  }
  outgoingLight *= showroomLevel * (1.0 + ${WASH_STRENGTH.toFixed(2)} * showroomWash * vec3(1.0, 0.92, 0.78));
}
`;

function washed(material: MeshBasicMaterial, uniforms: ShowroomUniforms) {
  const copy = material.clone();
  const earlier = material.onBeforeCompile;
  const earlierKey = material.customProgramCacheKey();
  copy.onBeforeCompile = (shader, renderer) => {
    earlier.call(copy, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vShowroomPosition;\n${shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvShowroomPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;")}`;
    shader.fragmentShader = `${FRAGMENT_HEADER}${shader.fragmentShader.replace("#include <opaque_fragment>", `${FRAGMENT_BODY}#include <opaque_fragment>`)}`;
  };
  copy.customProgramCacheKey = () => `${earlierKey}|showroom`;
  return copy;
}

/** Gives the room its own material copies (useGLTF shares them between scenes); returns the undo. */
export function applyShowroomMaterials(root: Object3D, uniforms: ShowroomUniforms) {
  const copies = new Map<Material, Material>();
  const restore: (() => void)[] = [];
  const copy = (material: Material) => {
    if (!(material instanceof MeshBasicMaterial) && !(material instanceof MeshStandardMaterial)) return material;
    let replacement = copies.get(material);
    if (!replacement) {
      if (material instanceof MeshBasicMaterial) replacement = washed(material, uniforms);
      else {
        replacement = material.clone();
        replacement.onBeforeCompile = material.onBeforeCompile;
        replacement.userData.showroomEmissive = material.emissiveIntensity;
      }
      copies.set(material, replacement);
    }
    return replacement;
  };
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const original = node.material;
    node.material = Array.isArray(original) ? original.map(copy) : copy(original);
    restore.push(() => { node.material = original; });
  });
  return () => { restore.forEach(undo => undo()); copies.forEach(material => material.dispose()); };
}

export function setShowroom(root: Object3D, uniforms: ShowroomUniforms, on: boolean, cones: ShowroomCone[]) {
  uniforms.showroomLevel.value = on ? 1 : ROOM_OFF_LEVEL;
  const lit = on ? cones.slice(0, MAX_CONES) : [];
  uniforms.showroomCount.value = lit.length;
  lit.forEach((cone, index) => {
    uniforms.showroomOrigin.value[index].set(cone.origin.x, cone.origin.y, cone.origin.z, cone.range);
    uniforms.showroomAim.value[index].set(cone.direction.x, cone.direction.y, cone.direction.z, cone.cosOuter);
    uniforms.showroomInner.value[index] = cone.cosInner;
  });
  // Lit materials follow the dimmed scene lights; only their own glow needs turning down here.
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      const base = material.userData.showroomEmissive as number | undefined;
      if (base !== undefined) (material as MeshStandardMaterial).emissiveIntensity = base * uniforms.showroomLevel.value;
    }
  });
}

/** Applies the viewer's switch and downlights to a loaded room model. */
export function useShowroomRoom(root: Object3D) {
  const showroom = useContext(ShowroomContext);
  const active = showroom !== null;
  const uniforms = useMemo(createShowroomUniforms, []);
  useEffect(() => active ? applyShowroomMaterials(root, uniforms) : undefined, [active, root, uniforms]);
  useEffect(() => { if (showroom) setShowroom(root, uniforms, showroom.on, showroom.cones); }, [showroom, root, uniforms]);
}
