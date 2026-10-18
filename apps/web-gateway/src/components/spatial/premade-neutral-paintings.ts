import { Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material, type Object3D, type Texture } from "three";

/** Atlas masks cover calibrated painting regions, leaving the rest of each shared texture intact. */
export function neutralizeAtlasPaintings(scene: Object3D, masks: ReadonlyMap<string, Texture>): () => void {
  const replacements = new Map<Material, Material>();
  function replace(original: Material) {
    const mask = masks.get(original.name);
    if (!mask || (!(original instanceof MeshStandardMaterial) && !(original instanceof MeshBasicMaterial)) || !original.map) return original;
    const cached = replacements.get(original);
    if (cached) return cached;
    const copy = original.clone();
    copy.name = original.name + "__neutral_canvas";
    copy.onBeforeCompile = shader => {
      shader.uniforms.paintingMask = { value: mask };
      shader.fragmentShader = "uniform sampler2D paintingMask;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
        #ifdef USE_MAP
        float canvasMask = smoothstep(0.01, 0.1, texture2D(paintingMask, vMapUv).r);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.64, 0.61, 0.55), canvasMask);
        #endif`);
    };
    copy.customProgramCacheKey = () => "premade-neutral-atlas-v1";
    replacements.set(original, copy);
    return copy;
  }
  scene.traverse(node => {
    if (node instanceof Mesh) node.material = Array.isArray(node.material) ? node.material.map(replace) : replace(node.material);
  });
  return () => replacements.forEach(material => material.dispose());
}
