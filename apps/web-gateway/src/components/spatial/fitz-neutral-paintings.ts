import { Mesh, MeshStandardMaterial, type Material, type Object3D } from "three";

// Explicitly reviewed GLB materials. Frame-only material 33 is deliberately excluded.
export const FITZ_PAINTING_MATERIAL_NAMES = new Set<string>([
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_2387",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_PD.6-2002",
  "4d0969734a51153402431472248fb465",
  "PD.6-1984",
  "PD.7-1982",
  "75x68.6",
  "accesspdppdp82PD.207-1948_201710_adn21_dc2",
  "60x73.5",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_PD.44-1986",
  "62.2x51.5",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_PD.2-1953",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp82_PD.9-1966_1_201104_adn21_dc2",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp67_PD.968-1963_CE",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_PD.108-1975",
  "access_pdp_pdp82_pd.73-1978_1_201805_adn21_dc2",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp82_pd.27-1998_200901_adn21_dc2",
  "PD.12-1972",
  "PD.13-1972",
  "large_1641_mas_legacy",
  "38.2x46.2",
  "PD.4-1950",
  "PD.10-1955",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp3_499asterisk",
  "IMG_0090",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_PD.26-1998",
  "IMG_0091",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_1017",
  "http___www-img.fitzmuseum.cam.ac.uk_img_pdp_pdp2_1016",
  "IMG_0095",
  "stubbs-21",
  "52x82.5",
  "55x46",
  "CAM_CCF_KCL_GORE1-001",
  "CAM_CCF_KCL_GORE2-001",
  "material_70",
  "image62",
  "image3",
  "19x27",
  "3bde115010ed9c0860f7a28675574a04",
  "CAM_CCF_KCL_BRAQ2-001",
  "Argenteuill__the_Bridge_Under_Repair"
]);

// These textures contain both a painting and its frame. Mask only the inner canvas.
export const FITZ_MIXED_PAINTING_MASKS: Record<string, readonly [number, number, number, number]> = {
  "IMG_0089": [0.2, 0.8, 0.176, 0.815],
  "nicholson_1_202105_mfj22_mas1": [0.165, 0.825, 0.136, 0.839],
  "IMG_5198": [0.022, 0.985, 0.035, 0.97],
};

/** Mutates only a cloned scene's material references; never the cached source materials. */
export function neutralizeFitzPaintings(scene: Object3D): () => void {
  const replacements = new Map<Material, Material>();
  function replace(original: Material) {
    const mask = FITZ_MIXED_PAINTING_MASKS[original.name];
    if (!mask && !FITZ_PAINTING_MATERIAL_NAMES.has(original.name)) return original;
    const cached = replacements.get(original);
    if (cached) return cached;
    let backing: Material;
    if (mask && original instanceof MeshStandardMaterial && original.map) {
      const copy = original.clone();
      copy.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
          #ifdef USE_MAP
          float canvasMask = step(${mask[0]}, vMapUv.x) * step(vMapUv.x, ${mask[1]}) * step(${mask[2]}, vMapUv.y) * step(vMapUv.y, ${mask[3]});
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.64, 0.61, 0.55), canvasMask);
          #endif`);
      };
      copy.customProgramCacheKey = () => "fitz-neutral-canvas-" + mask.join(",");
      backing = copy;
    } else {
      backing = new MeshStandardMaterial({ color: "#d1cbc0", roughness: 1, metalness: 0, side: original.side });
    }
    backing.name = original.name + "__neutral_canvas";
    replacements.set(original, backing);
    return backing;
  }
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.material = Array.isArray(node.material) ? node.material.map(replace) : replace(node.material);
  });
  return () => { replacements.forEach(material => material.dispose()); };
}
