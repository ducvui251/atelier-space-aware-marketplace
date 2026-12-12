import { describe, expect, it } from "vitest";
import { buildArtworkQuadGltf } from "./artwork-quad-gltf";

type Accessor = { bufferView: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] };
type BufferView = { buffer: number; byteOffset: number; byteLength: number; target: number };
type Gltf = {
  asset: { version: string };
  accessors: Accessor[];
  bufferViews: BufferView[];
  buffers: { byteLength: number; uri: string }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[];
  images: { uri: string }[];
  nodes: { name: string }[];
};

const build = (widthCm: number, heightCm: number) =>
  buildArtworkQuadGltf({ widthCm, heightCm, imageUrl: "http://example.test/img/a.jpg", title: "Study" }) as Gltf;

const decodeBuffer = (gltf: Gltf) => {
  const prefix = "data:application/octet-stream;base64,";
  expect(gltf.buffers[0].uri.startsWith(prefix)).toBe(true);
  return Buffer.from(gltf.buffers[0].uri.slice(prefix.length), "base64");
};

// Reads the float32 VEC3 values of one POSITION accessor straight from the embedded buffer.
const readPositions = (gltf: Gltf, accessorIndex: number) => {
  const bytes = decodeBuffer(gltf);
  const accessor = gltf.accessors[accessorIndex];
  const view = gltf.bufferViews[accessor.bufferView];
  const floats = new Float32Array(bytes.buffer.slice(bytes.byteOffset + view.byteOffset, bytes.byteOffset + view.byteOffset + view.byteLength));
  const points: number[][] = [];
  for (let i = 0; i < accessor.count; i++) points.push([floats[i * 3], floats[i * 3 + 1], floats[i * 3 + 2]]);
  return points;
};

describe("buildArtworkQuadGltf", () => {
  it.each([
    [60, 80],
    [120, 90],
    [35.5, 200],
  ])("POSITION accessors span exactly widthCm/100 x heightCm/100 metres, 0.02 m deep (%s x %s cm)", (widthCm, heightCm) => {
    const gltf = build(widthCm, heightCm);
    const hw = widthCm / 100 / 2;
    const hh = heightCm / 100 / 2;
    const front = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
    const rest = gltf.accessors[gltf.meshes[0].primitives[1].attributes.POSITION];

    // Front face sits on z = +depth/2.
    [-hw, -hh, 0.01].forEach((value, i) => expect(front.min![i]).toBeCloseTo(value, 10));
    [hw, hh, 0.01].forEach((value, i) => expect(front.max![i]).toBeCloseTo(value, 10));
    // The other five faces close the box from z = -depth/2 to +depth/2.
    [-hw, -hh, -0.01].forEach((value, i) => expect(rest.min![i]).toBeCloseTo(value, 10));
    [hw, hh, 0.01].forEach((value, i) => expect(rest.max![i]).toBeCloseTo(value, 10));

    // The overall size read from min/max is the artwork's real size in metres.
    expect(rest.max![0] - rest.min![0]).toBeCloseTo(widthCm / 100, 10);
    expect(rest.max![1] - rest.min![1]).toBeCloseTo(heightCm / 100, 10);
    expect(rest.max![2] - rest.min![2]).toBeCloseTo(0.02, 10);
  });

  it("declared min/max agree with the vertex data actually stored in the buffer", () => {
    const gltf = build(60, 80);
    for (const accessorIndex of [0, 4]) {
      const accessor = gltf.accessors[accessorIndex];
      const points = readPositions(gltf, accessorIndex);
      for (let axis = 0; axis < 3; axis++) {
        const values = points.map((p) => p[axis]);
        // Stored as float32, declared as float64, so compare at float32 precision.
        expect(Math.min(...values)).toBeCloseTo(accessor.min![axis], 6);
        expect(Math.max(...values)).toBeCloseTo(accessor.max![axis], 6);
      }
    }
  });

  it("buffer byteLength equals the decoded data URI length and the sum of the buffer views", () => {
    const gltf = build(60, 80);
    const bytes = decodeBuffer(gltf);
    // front: 4 positions (48 B) + 4 normals (48 B) + 4 uvs (32 B) + 6 indices (12 B) = 140 B
    // rest:  20 positions (240 B) + 20 normals (240 B) + 30 indices (60 B) = 540 B
    expect(gltf.buffers[0].byteLength).toBe(680);
    expect(bytes.length).toBe(gltf.buffers[0].byteLength);
    expect(gltf.bufferViews.reduce((sum, view) => sum + view.byteLength, 0)).toBe(680);

    // Views are contiguous, in order, and each one is 4-byte aligned as glTF requires for float data.
    let offset = 0;
    for (const view of gltf.bufferViews) {
      expect(view.byteOffset).toBe(offset);
      expect(view.byteOffset % 4).toBe(0);
      offset += view.byteLength;
    }
  });

  it("the buffer length does not depend on the artwork size", () => {
    expect(build(10, 10).buffers[0].byteLength).toBe(build(300, 150).buffers[0].byteLength);
  });

  it("each accessor's count x component size fits its buffer view", () => {
    const gltf = build(60, 80);
    const componentBytes: Record<number, number> = { 5126: 4, 5123: 2 };
    const components: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3 };
    for (const accessor of gltf.accessors) {
      expect(accessor.count * components[accessor.type] * componentBytes[accessor.componentType]).toBe(gltf.bufferViews[accessor.bufferView].byteLength);
    }
  });

  it("is a glTF 2.0 asset that textures the front with the given image and names the node after the title", () => {
    const gltf = build(60, 80);
    expect(gltf.asset.version).toBe("2.0");
    expect(gltf.images).toEqual([{ uri: "http://example.test/img/a.jpg" }]);
    expect(gltf.nodes[0].name).toBe("Study");
  });
});
