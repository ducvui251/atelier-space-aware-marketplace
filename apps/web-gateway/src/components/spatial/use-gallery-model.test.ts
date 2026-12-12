import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { Matrix4, Quaternion, Vector3 } from "three";
import { EXHIBITION_ROOM_OPTIONS } from "../exhibitions/exhibition-room-options";
import { EXHIBITION_DECORATION_KINDS, UpdateExhibitionBuilderRequestSchema, UpdateExhibitionRequestSchema } from "@atelier/contracts";
import { DECORATION_CATALOG } from "./exhibition/decoration-catalog";

const { gl, loader, model, useGLTF } = vi.hoisted(() => ({
  gl: { extensions: { has: () => false }, capabilities: { isWebGL2: true } },
  loader: { setKTX2Loader: vi.fn() },
  model: { scene: {} },
  useGLTF: vi.fn(),
}));
vi.mock("@react-three/fiber", () => ({ useThree: (select: (state: unknown) => unknown) => select({ gl }) }));
vi.mock("@react-three/drei", () => ({ useGLTF }));
// React hooks are mocked above; exercise the loader wiring directly.
import { useGalleryModel as loadGalleryModel } from "./use-gallery-model";

it("shares a locally hosted KTX2 decoder for rooms and decor while retaining geometry decoders", () => {
  useGLTF.mockImplementation((_path, _draco, _meshopt, extendLoader) => {
    extendLoader(loader);
    return model;
  });
  const paths = ["/pre-made-models/gallery.glb", "/pre-made-models/decor/bench.glb"];
  for (const path of paths) {
    expect(loadGalleryModel(path)).toBe(model);
    expect(useGLTF).toHaveBeenCalledWith(path, "/draco/", true, expect.any(Function));
  }
  const decoder = loader.setKTX2Loader.mock.calls[0][0];
  expect(loader.setKTX2Loader.mock.calls[1][0]).toBe(decoder);
  expect(decoder.transcoderPath).toBe("/basis/");
  expect(decoder.workerConfig).not.toBeNull();
  const wasm = readFileSync("public/basis/basis_transcoder.wasm");
  expect(wasm.subarray(0, 4)).toEqual(Buffer.from([0, 97, 115, 109]));
  expect(readFileSync("public/basis/basis_transcoder.js", "utf8")).toContain("BASIS");
});

function readModel(file: string) {
  const bytes = readFileSync(resolve("public/pre-made-models", file));
  const jsonSize = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString("utf8", 20, 20 + jsonSize));
  return { bytes, doc, binary: bytes.subarray(28 + jsonSize) };
}

it("accepts every selectable gallery in gateway and backend update schemas", () => {
  expect(EXHIBITION_ROOM_OPTIONS).toHaveLength(16);
  for (const id of ["vr-modern-gallery-room", "abandoned-vr-gallery", "hotel-lobby-model", "vr-gallery-04-underground"]) {
    expect(EXHIBITION_ROOM_OPTIONS.map((option) => option.id)).not.toContain(id);
  }
  for (const option of EXHIBITION_ROOM_OPTIONS) {
    expect(option.thumbnailFile, option.id).toBeTruthy();
    const thumbnail = readFileSync(resolve("public/pre-made-models", option.thumbnailFile!));
    expect(thumbnail.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(UpdateExhibitionBuilderRequestSchema.safeParse({ roomTemplateId: option.id }).success, option.id).toBe(true);
    expect(UpdateExhibitionRequestSchema.safeParse({
      roomTemplateId: option.id,
      requesterId: "00000000-0000-4000-8000-000000000001",
      requesterRole: "admin",
    }).success, option.id).toBe(true);
  }
});

it("decodes gallery, prop and additional model assets with local KTX2 and Draco decoders", async () => {
  const require = createRequire(import.meta.url);
  const basis = await require(resolve("public/basis/basis_transcoder.js"))({
    wasmBinary: readFileSync("public/basis/basis_transcoder.wasm"),
  });
  basis.initializeBasis();
  const draco = await require(resolve("public/draco/draco_wasm_wrapper.js"))({
    wasmBinary: readFileSync("public/draco/draco_decoder.wasm"),
  });
  const files = new Set(EXHIBITION_ROOM_OPTIONS.flatMap((option) => [
    option.modelFile!,
    ...("decor" in option ? option.decor!.map(({ file }) => `decor/${file}`) : []),
  ]));
  expect(files.size).toBe(20);
  // Every placeable prop must also load and be credited.
  const credited = JSON.parse(readFileSync("public/pre-made-models/models.json", "utf8")).thirdPartyAttributions.map((entry: { file: string }) => entry.file);
  for (const kind of EXHIBITION_DECORATION_KINDS) {
    expect(credited, kind).toContain(`decor/${DECORATION_CATALOG[kind].file}`);
    files.add(`decor/${DECORATION_CATALOG[kind].file}`);
  }
  const manifest = JSON.parse(readFileSync("public/pre-made-models/models.json", "utf8"));
  for (const model of manifest.compression.additionalModels) files.add(model.file);
  for (const file of files) {
    expect(file).toMatch(/\.glb$/);
    const { bytes, doc, binary } = readModel(file);
    expect(bytes.readUInt32LE(8)).toBe(bytes.length);
    expect(doc.extensionsRequired, file).toContain("KHR_draco_mesh_compression");
    if (doc.images?.length) expect(doc.extensionsRequired).toContain("KHR_texture_basisu");
    for (const image of doc.images ?? []) {
      expect(image.mimeType, file).toBe("image/ktx2");
      const view = doc.bufferViews[image.bufferView];
      const start = view.byteOffset ?? 0;
      const texture = new basis.KTX2File(new Uint8Array(binary.subarray(start, start + view.byteLength)));
      try {
        expect(texture.isValid()).toBe(true);
        expect(texture.getLevels()).toBe(1 + Math.floor(Math.log2(Math.max(texture.getWidth(), texture.getHeight()))));
        if (file === "vr-modern-gallery-decorated.glb") expect([texture.getWidth(), texture.getHeight()]).toEqual([4096, 4096]);
        if (file === "the-picture-gallery.glb") expect([texture.getWidth(), texture.getHeight()]).toEqual([8192, 8192]);
        if (file === "sbhs-art-gallery.glb") {
          expect(texture.getWidth()).toBe(texture.getHeight());
          expect([512, 2048]).toContain(texture.getWidth());
          if (image === doc.images[0]) expect(texture.getWidth()).toBe(2048);
        }
        expect(texture.startTranscoding()).toBeTruthy();
        for (const format of [2, 13]) {
          const pixels = new Uint8Array(texture.getImageTranscodedSizeInBytes(0, 0, 0, format));
          expect(texture.transcodeImage(pixels, 0, 0, 0, format, 0, -1, -1)).toBeTruthy();
        }
      } finally { texture.close(); texture.delete(); }
    }
    for (const mesh of doc.meshes) {
      for (const primitive of mesh.primitives) {
        const extension = primitive.extensions?.KHR_draco_mesh_compression;
        if (!extension) {
          // Draco supports triangles; retain points and lines as ordinary accessors.
          expect(primitive.mode ?? 4, file).not.toBe(4);
          const view = doc.bufferViews[doc.accessors[primitive.attributes.POSITION].bufferView];
          expect(view.byteLength, file).toBeGreaterThan(0);
          continue;
        }
        const view = doc.bufferViews[extension.bufferView];
        const data = binary.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
        const decoder = new draco.Decoder();
        const buffer = new draco.DecoderBuffer();
        const decoded = new draco.Mesh();
        const positions = new draco.DracoFloat32Array();
        let status;
        try {
          buffer.Init(new Int8Array(data), data.length);
          status = decoder.DecodeBufferToMesh(buffer, decoded);
          expect(status.ok(), file).toBe(true);
          expect(decoded.num_faces() * 3).toBe(doc.accessors[primitive.indices].count);
          const attribute = decoder.GetAttributeByUniqueId(decoded, extension.attributes.POSITION);
          expect(decoder.GetAttributeFloatForAllPoints(decoded, attribute, positions)).toBe(true);
          if (file === "the-picture-gallery.glb") {
            const meshIndex = doc.meshes.indexOf(mesh);
            const nodeIndex = doc.nodes.findIndex((node: { mesh?: number }) => node.mesh === meshIndex);
            const worldMatrix = (index: number): Matrix4 => {
              const node = doc.nodes[index];
              const local = node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4().compose(
                new Vector3(...(node.translation ?? [0, 0, 0])),
                new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
                new Vector3(...(node.scale ?? [1, 1, 1])),
              );
              const parent = doc.nodes.findIndex((item: { children?: number[] }) => item.children?.includes(index));
              return parent < 0 ? local : worldMatrix(parent).multiply(local);
            };
            const transform = new Matrix4().makeTranslation(-0.081597193, -0.347876598, 0.305398758)
              .multiply(new Matrix4().makeScale(20, 20, 20)).multiply(worldMatrix(nodeIndex));
            const face = new draco.DracoInt32Array();
            const vertices = [new Vector3(), new Vector3(), new Vector3()];
            try {
              for (let i = 0; i < decoded.num_faces(); i++) {
                decoder.GetFaceFromMesh(decoded, i, face);
                for (let j = 0; j < 3; j++) {
                  const offset = face.GetValue(j) * 3;
                  vertices[j].set(positions.GetValue(offset), positions.GetValue(offset + 1), positions.GetValue(offset + 2)).applyMatrix4(transform);
                }
                const [a, b, c] = vertices;
                const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
                if (x < -2.86 && z < -3.1 && z > -7.65 && y > 0.15 && y < 2.35) {
                  expect(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)), "doorway scan artifact").toBeLessThanOrEqual(0.18);
                }
              }
            } finally { draco.destroy(face); }
          }
          const accessor = doc.accessors[primitive.attributes.POSITION];
          expect(decoded.num_points()).toBe(accessor.count);
          // Draco quantizes in mesh units; some source meshes use millimetres.
          const extent = Math.max(...accessor.max.map((value: number, axis: number) => value - accessor.min[axis]));
          const magnitude = Math.max(...accessor.min.map(Math.abs), ...accessor.max.map(Math.abs));
          const tolerance = Math.max(0.002, 2 * extent / 65535 + magnitude * 2 ** -22);
          for (let axis = 0; axis < 3; axis++) {
            let min = Infinity, max = -Infinity;
            for (let point = 0; point < decoded.num_points(); point++) {
              const value = positions.GetValue(point * 3 + axis);
              min = Math.min(min, value); max = Math.max(max, value);
            }
            expect(Math.abs(min - accessor.min[axis]), file).toBeLessThan(tolerance);
            expect(Math.abs(max - accessor.max[axis]), file).toBeLessThan(tolerance);
          }
        } finally {
          if (status) draco.destroy(status);
          for (const value of [positions, decoded, buffer, decoder]) draco.destroy(value);
        }
      }
    }
  }
}, 60_000);
