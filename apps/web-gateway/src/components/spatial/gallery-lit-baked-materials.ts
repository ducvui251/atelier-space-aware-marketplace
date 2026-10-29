import { Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material, type Object3D } from "three";

/** Keep the baked room as an emissive base, adding a modest response to gallery lamps. */
export function lightRoundGalleryMaterials(root: Object3D) {
  const replacements = new Map<MeshBasicMaterial, MeshStandardMaterial>();
  const restore: (() => void)[] = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const original = node.material;
    const convert = (material: Material) => {
      if (!(material instanceof MeshBasicMaterial) || !/^(FloorAndWalls_Baked_trans|Picture_Frame_Baked)$/.test(material.name)) return material;
      let lit = replacements.get(material);
      if (!lit) {
        lit = new MeshStandardMaterial({ name: material.name, map: material.map, color: material.color.clone().multiplyScalar(0.3), emissive: material.color, emissiveMap: material.map, emissiveIntensity: 0.85, roughness: 0.9, side: material.side, transparent: material.transparent, opacity: material.opacity, alphaTest: material.alphaTest, depthWrite: material.depthWrite });
        replacements.set(material, lit);
      }
      return lit;
    };
    node.material = Array.isArray(original) ? original.map(convert) : convert(original);
    restore.push(() => { node.material = original; });
  });
  return () => { restore.forEach(fn => fn()); replacements.forEach(material => material.dispose()); };
}
