import { Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material, type Object3D } from "three";

/** Preserve baked illumination without mutating useGLTF's shared material cache. */
export function preserveBakedModelMaterials(scene: Object3D, names: readonly string[] = []) {
  if (!names.length) return () => undefined;
  const replacements = new Map<Material, Material>();
  function replace(material: Material) {
    if (!names.includes(material.name) || !(material instanceof MeshStandardMaterial)) return material;
    if (!replacements.has(material)) {
      replacements.set(material, new MeshBasicMaterial({
        name: material.name, color: material.color, map: material.map, side: material.side,
        transparent: material.transparent, opacity: material.opacity, alphaTest: material.alphaTest,
        depthWrite: material.depthWrite, toneMapped: false,
      }));
    }
    return replacements.get(material)!;
  }
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.material = Array.isArray(node.material) ? node.material.map(replace) : replace(node.material);
  });
  return () => replacements.forEach(material => material.dispose());
}
