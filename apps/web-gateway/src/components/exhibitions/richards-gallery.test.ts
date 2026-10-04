import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Box3, Object3D, Texture, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ExhibitionRoomTemplateIdSchema } from "@atelier/contracts";
import { getExhibitionRoomOption } from "./exhibition-room-options";

interface GalleryDocument {
  nodes: { matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[]; mesh?: number }[];
  scenes: { nodes: number[] }[];
  scene?: number;
  accessors: { bufferView: number; type: string; componentType: number; count: number; byteOffset?: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
  meshes: { primitives: { material: number; attributes: { POSITION: number }; indices: number }[] }[];
  materials: { name: string; pbrMetallicRoughness: { baseColorTexture?: unknown } }[];
}

describe("Richard's cleaned gallery", () => {
  it("loads a clean shell with artwork guides on its actual walls", async () => {
    const option = getExhibitionRoomOption("richards-art-gallery")!;
    expect(ExhibitionRoomTemplateIdSchema.parse(option.id)).toBe(option.id);
    const file = readFileSync(resolve("public/pre-made-models", option.modelFile!));
    expect(file.toString("ascii", 0, 4)).toBe("glTF");
    expect(file.readUInt32LE(8)).toBe(file.length);
    const jsonSize = file.readUInt32LE(12);
    const doc: GalleryDocument = JSON.parse(file.toString("utf8", 20, 20 + jsonSize));
    const binaryOffset = 28 + jsonSize;
    const objects: Object3D[] = doc.nodes.map((node) => {
      const object = new Object3D();
      if (node.matrix) {
        object.matrix.fromArray(node.matrix);
        object.matrix.decompose(object.position, object.quaternion, object.scale);
      } else {
        if (node.translation) object.position.fromArray(node.translation);
        if (node.rotation) object.quaternion.fromArray(node.rotation);
        if (node.scale) object.scale.fromArray(node.scale);
      }
      return object;
    });
    doc.nodes.forEach((node, i) => node.children?.forEach((child) => objects[i].add(objects[child])));
    doc.scenes[doc.scene ?? 0].nodes.forEach((i: number) => objects[i].updateMatrixWorld(true));
    const read = (id: number): number[][] => {
      const accessor = doc.accessors[id];
      const view = doc.bufferViews[accessor.bufferView];
      const components = accessor.type === "VEC3" ? 3 : 1;
      const size = accessor.componentType === 5123 ? 2 : 4;
      return Array.from({ length: accessor.count }, (_, index) => Array.from({ length: components }, (_, component) => {
        const offset = binaryOffset + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
          + index * (view.byteStride ?? components * size) + component * size;
        return accessor.componentType === 5126 ? file.readFloatLE(offset)
          : size === 2 ? file.readUInt16LE(offset) : file.readUInt32LE(offset);
      }));
    };
    const loader = new GLTFLoader();
    // Geometry check in Node: skip decoding image pixels, retain real morph bounds.
    loader.register((parser) => ({ name: "GeometryCheck", async beforeRoot() {
      parser.loadTexture = async () => new Texture();
    } }));
    const gltf = await loader.parseAsync(Uint8Array.from(file).buffer, "");
    const bounds = new Box3().setFromObject(gltf.scene);
    const walls: Triangle[] = [];
    doc.nodes.forEach((node, i) => {
      if (node.mesh === undefined) return;
      doc.meshes[node.mesh].primitives.forEach((primitive) => {
        const material = doc.materials[primitive.material];
        if (material.name !== "door_manual_bake") expect(material.name).not.toMatch(/manual|manua|manuel|projection|dream_catcher/i);
        const vertices = read(primitive.attributes.POSITION).map((v) => new Vector3().fromArray(v).applyMatrix4(objects[i].matrixWorld));
        if (!["Walls", "Walls_a", "Material_3993"].includes(material.name)) return;
        expect(material.pbrMetallicRoughness.baseColorTexture).toBeUndefined();
        const indices = read(primitive.indices).flat();
        for (let j = 0; j < indices.length; j += 3) {
          const triangle = new Triangle(...indices.slice(j, j + 3).map((index) => vertices[index]) as [Vector3, Vector3, Vector3]);
          if (Math.abs(triangle.getNormal(new Vector3()).y) < 0.3) walls.push(triangle);
        }
      });
    });
    bounds.getSize(new Vector3()).toArray().forEach((size, i) => expect(size).toBeCloseTo(option.dimensionsMeters![i], 1));
    const center = bounds.getCenter(new Vector3());
    const misplaced: unknown[] = [];
    for (const surface of option.placementSurfaces!) {
      const angle = "angleRadians" in surface ? surface.angleRadians : 0;
      for (const fraction of [-0.5, 0, 0.5]) {
        const point = new Vector3(
          surface.center[0] + center.x + fraction * surface.width * Math.cos(angle),
          1.5 + bounds.min.y,
          surface.center[1] + center.z + fraction * surface.width * Math.sin(angle),
        );
        const distance = Math.min(...walls.map((triangle) => triangle.closestPointToPoint(point, new Vector3()).distanceTo(point)));
        if (distance >= 0.12) misplaced.push({ center: surface.center, fraction, distance });
      }
      expect(Math.hypot(...surface.normal)).toBeCloseTo(1);
    }
    expect(misplaced).toEqual([]);
  });
});
