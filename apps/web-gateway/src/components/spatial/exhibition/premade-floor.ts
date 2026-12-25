import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Object3D, Raycaster, Vector3 } from "three";

export const PREMADE_FLOOR_NAME = "Premade gallery walking surface";
const cache = new WeakMap<Object3D, PremadeFloor>();
const FLOOR_MATERIALS: Record<string, readonly string[]> = {
  "art-gallery": ["floor"],
  "vr-gallery-round-baked": ["FloorAndWalls_Baked_trans"],
  "vr-gallery-house-baked": ["FloorBaked", "Terasse_baked"],
  "abandoned-vr-gallery": ["RoomBaked"],
  "vr-gallery-product-painting": ["floor", "floormat1", "floormat2"],
  "vr-gallery-japanese-garden": ["floor"],
  "sbhs-art-gallery": ["Material_32287"],
  "gallery-3-fitz-favourites": [
    "12_light_parquet_texture-seamless",
    "49-226106-381x300-01",
    "98_walnut_wood_medium_color_DIFF",
    "67_slab_marble_ivory_cream_texture-seamless",
    "14_slab_marble_still_grey_texture-seamless_hr",
  ],
  "wood-skylight-gallery": ["MATCAP_piece"],
};

// Measured opening between Hallwyl's Great Drawing Room and Morning Room.
// Coordinates are in the same normalized frame as the artwork slots.
export const HALLWYL_DOORWAY = { minX: -0.2, maxX: 1.2, minZ: 6.7, maxZ: 7.65, fromY: 0.065, toY: 0.15 };

/** A small horizontal-surface proxy, built once from the existing model. No physics world. */
export function buildPremadeFloor(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const mesh = new Group();
  const material = new MeshBasicMaterial({ side: DoubleSide, transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  const allowed = FLOOR_MATERIALS[root.userData.roomTemplateId];
  const hallwyl = root.userData.roomTemplateId === "hallwyl-museum-first-floor";
  const fitz = root.userData.roomTemplateId === "gallery-3-fitz-favourites";
  const elevation = root.parent?.getWorldPosition(new Vector3()).y ?? 0;
  let triangleCount = 0;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), normal = new Vector3(), edge = new Vector3();
  root.traverse(node => {
    if (!(node instanceof Mesh) || /^NeutralCanvas_/.test(node.name)) return;
    const sourceGeometry: BufferGeometry = node.geometry;
    const attribute = sourceGeometry.getAttribute("position"), indices = sourceGeometry.index;
    if (!attribute) return;
    const positions: number[] = [];
    for (let index = 0, count = indices?.count ?? attribute.count; index + 2 < count; index += 3) {
      if (allowed) {
        const source = Array.isArray(node.material) ? node.material[sourceGeometry.groups.find(group => index >= group.start && index < group.start + group.count)?.materialIndex ?? 0] : node.material;
        if (!source || !allowed.includes(source.name)) continue;
      }
      a.fromBufferAttribute(attribute, indices?.getX(index) ?? index).applyMatrix4(node.matrixWorld);
      b.fromBufferAttribute(attribute, indices?.getX(index + 1) ?? index + 1).applyMatrix4(node.matrixWorld);
      c.fromBufferAttribute(attribute, indices?.getX(index + 2) ?? index + 2).applyMatrix4(node.matrixWorld);
      // This scan combines floors and furniture in the same room materials.
      // Its first-floor surfaces are below +0.25 m; keep lower staircase treads too.
      if (hallwyl && Math.max(a.y, b.y, c.y) > elevation + 0.25) continue;
      // Fitz reuses the floor trim materials on raised furniture and wall details.
      if (fitz && Math.max(a.y, b.y, c.y) > elevation + 0.03) continue;
      normal.subVectors(b, a).cross(edge.subVectors(c, a));
      // Floor treads and gentle ramps; omit walls, frames and tiny scan fragments.
      if (normal.lengthSq() < 0.000004 || Math.abs(normal.normalize().y) < 0.7) continue;
      positions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    }
    if (!positions.length) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    mesh.add(new Mesh(geometry, material));
    triangleCount += positions.length / 9;
  });
  if (fitz) {
    // The mesh has cutouts beneath decorative props in the central gallery.
    // Support that flat interior without extending the floor past its perimeter.
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([
      -8, elevation, -3, 8, elevation, -3, 8, elevation, 3,
      -8, elevation, -3, 8, elevation, 3, -8, elevation, 3,
    ], 3));
    geometry.computeBoundingSphere();
    mesh.add(new Mesh(geometry, material));
    triangleCount += 2;
  }
  if (hallwyl) {
    const p = HALLWYL_DOORWAY;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([
      p.minX, elevation + p.fromY, p.minZ, p.maxX, elevation + p.fromY, p.minZ, p.maxX, elevation + p.toY, p.maxZ,
      p.minX, elevation + p.fromY, p.minZ, p.maxX, elevation + p.toY, p.maxZ, p.minX, elevation + p.toY, p.maxZ,
    ], 3));
    geometry.computeBoundingSphere(); mesh.add(new Mesh(geometry, material)); triangleCount += 2;
  }
  const ray = new Raycaster();
  ray.ray.direction.set(0, -1, 0);
  return {
    mesh,
    triangleCount,
    height(x: number, z: number, current: number, initial = false): number | null {
      if (hallwyl && x >= HALLWYL_DOORWAY.minX && x <= HALLWYL_DOORWAY.maxX && z >= HALLWYL_DOORWAY.minZ && z <= HALLWYL_DOORWAY.maxZ) {
        const p = HALLWYL_DOORWAY;
        return elevation + p.fromY + (p.toY - p.fromY) * (z - p.minZ) / (p.maxZ - p.minZ);
      }
      ray.ray.origin.set(x, current + (initial ? 0.65 : 0.46), z);
      ray.far = initial ? 1.5 : 1.06;
      return ray.intersectObject(mesh, true)[0]?.point.y ?? null;
    },
    dispose() { mesh.children.forEach(child => (child as Mesh).geometry.dispose()); material.dispose(); },
  };
}

export type PremadeFloor = ReturnType<typeof buildPremadeFloor>;

export function getPremadeFloor(scene: Object3D | undefined): PremadeFloor | null {
  const root = scene?.getObjectByName(PREMADE_FLOOR_NAME);
  if (!root) return null;
  let floor = cache.get(root);
  if (!floor) { floor = buildPremadeFloor(root); cache.set(root, floor); }
  return floor;
}

export function disposePremadeFloor(root: Object3D) {
  cache.get(root)?.dispose();
  cache.delete(root);
}

/** Small substeps catch every tread, including long click-to-move requests. */
export function walkPremadeFloor(floor: PremadeFloor, from: { x: number; z: number; elevation: number }, to: { x: number; z: number }) {
  const count = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.12));
  let current = from;
  for (let index = 1; index <= count; index++) {
    const x = from.x + (to.x - from.x) * index / count, z = from.z + (to.z - from.z) * index / count;
    const height = floor.height(x, z, current.elevation);
    if (height === null) break; // Stop at an unsupported edge or a rise taller than a stair tread.
    current = { x, z, elevation: height };
  }
  return current;
}
