import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Box3, Object3D, Triangle, Vector3 } from "three";
import { createRequire } from "node:module";
import { ExhibitionRoomTemplateIdSchema } from "@atelier/contracts";
import { getExhibitionRoomOption } from "./exhibition-room-options";

interface GalleryDocument {
  nodes: { matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[]; mesh?: number }[];
  scenes: { nodes: number[] }[];
  scene?: number;
  accessors: { bufferView: number; type: string; componentType: number; count: number; byteOffset?: number }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  meshes: { primitives: { material: number; attributes: { POSITION: number }; indices: number; extensions: { KHR_draco_mesh_compression: { bufferView: number; attributes: { POSITION: number } } } }[] }[];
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
    const require = createRequire(import.meta.url);
    const draco = await require(resolve("public/draco/draco_wasm_wrapper.js"))({
      wasmBinary: readFileSync("public/draco/draco_decoder.wasm"),
    });
    const bounds = new Box3();
    const walls: Triangle[] = [];
    doc.nodes.forEach((node, i) => {
      if (node.mesh === undefined) return;
      doc.meshes[node.mesh].primitives.forEach((primitive) => {
        const material = doc.materials[primitive.material];
        if (material.name !== "door_manual_bake") expect(material.name).not.toMatch(/manual|manua|manuel|projection|dream_catcher/i);
        const extension = primitive.extensions.KHR_draco_mesh_compression;
        const view = doc.bufferViews[extension.bufferView];
        const start = binaryOffset + (view.byteOffset ?? 0);
        const data = file.subarray(start, start + view.byteLength);
        const decoder = new draco.Decoder(), buffer = new draco.DecoderBuffer(), mesh = new draco.Mesh();
        const positions = new draco.DracoFloat32Array(), face = new draco.DracoInt32Array();
        const vertices: Vector3[] = [], indices: number[] = [];
        let status;
        try {
          buffer.Init(new Int8Array(data), data.length);
          status = decoder.DecodeBufferToMesh(buffer, mesh);
          expect(status.ok()).toBe(true);
          const attribute = decoder.GetAttributeByUniqueId(mesh, extension.attributes.POSITION);
          expect(decoder.GetAttributeFloatForAllPoints(mesh, attribute, positions)).toBe(true);
          for (let point = 0; point < mesh.num_points(); point++) {
            const vertex = new Vector3(positions.GetValue(point * 3), positions.GetValue(point * 3 + 1), positions.GetValue(point * 3 + 2)).applyMatrix4(objects[i].matrixWorld);
            vertices.push(vertex); bounds.expandByPoint(vertex);
          }
          for (let index = 0; index < mesh.num_faces(); index++) {
            decoder.GetFaceFromMesh(mesh, index, face);
            indices.push(face.GetValue(0), face.GetValue(1), face.GetValue(2));
          }
        } finally {
          if (status) draco.destroy(status);
          for (const value of [face, positions, mesh, buffer, decoder]) draco.destroy(value);
        }
        if (!["Walls", "Walls_a", "Material_3993"].includes(material.name)) return;
        expect(material.pbrMetallicRoughness.baseColorTexture).toBeUndefined();
        for (let j = 0; j < indices.length; j += 3) {
          const triangle = new Triangle(...indices.slice(j, j + 3).map((index) => vertices[index]) as [Vector3, Vector3, Vector3]);
          if (Math.abs(triangle.getNormal(new Vector3()).y) < 0.3) walls.push(triangle);
        }
      });
    });
    // Actual vertex bounds exclude the loader's conservative padding for morph targets.
    bounds.getSize(new Vector3()).toArray().forEach((size, i) => expect(Math.abs(size - option.dimensionsMeters![i])).toBeLessThan(0.1));
    const center = bounds.getCenter(new Vector3());
    const misplaced: unknown[] = [];
    for (const surface of option.placementSurfaces!) {
      const angle = surface.angleRadians ?? (surface.axis === "x" ? 0 : Math.PI / 2);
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
