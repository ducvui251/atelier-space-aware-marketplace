// Trim a room model's blank canvas quad to its artwork slot, for canvases that overhang their frame.
//
// Usage: node --experimental-strip-types scripts/slot-audit/trim-canvas-to-slot.mjs <gallery-id> <slot> [<slot> ...]
//
// The runtime GLBs are Draco + KTX2 compressed and their sources are not in the repo, so this does not
// re-encode the model. It Draco-encodes one new 4-vertex quad per named canvas, appends it to the end of
// the binary chunk and points that one primitive at it; every other byte of geometry and texture is untouched.
// The quad is the slot's own outline, shrunk by INSET, on the original canvas plane, so the picture panel
// (which renders in front of that plane) always covers it.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { GALLERY_ARTWORK_SLOTS } from '../../packages/contracts/src/gallery-artwork-slots.ts';
import { NEW_PREMADE_GALLERY_MODELS } from '../../packages/contracts/src/new-premade-gallery-models.ts';

const INSET = 0.985;
// Same quantization as the rest of the gallery models (see models.json "compression").
const POSITION_BITS = 16, NORMAL_BITS = 14;
// draco3d is a transitive dependency (via three's tooling), so resolve it from the pnpm store.
const store = path.resolve('node_modules/.pnpm');
const dracoFolder = readdirSync(store).find(name => name.startsWith('draco3d@'));
if (!dracoFolder) throw new Error('draco3d not found in node_modules/.pnpm; run pnpm install first');
const draco = await createRequire(import.meta.url)(path.join(store, dracoFolder, 'node_modules/draco3d')).createEncoderModule({});
function encodeQuad(positions, normals) {
  const encoder = new draco.Encoder(), builder = new draco.MeshBuilder(), mesh = new draco.Mesh();
  try {
    builder.AddFacesToMesh(mesh, 2, new Uint32Array([0, 1, 2, 0, 2, 3]));
    const position = builder.AddFloatAttributeToMesh(mesh, draco.POSITION, 4, 3, positions);
    const normal = builder.AddFloatAttributeToMesh(mesh, draco.NORMAL, 4, 3, normals);
    encoder.SetAttributeQuantization(draco.POSITION, POSITION_BITS);
    encoder.SetAttributeQuantization(draco.NORMAL, NORMAL_BITS);
    const out = new draco.DracoInt8Array();
    const length = encoder.EncodeMeshToDracoBuffer(mesh, out);
    if (length <= 0) throw new Error('Draco encoding failed');
    const data = Buffer.alloc(length);
    for (let i = 0; i < length; i++) data[i] = out.GetValue(i);
    draco.destroy(out);
    return { data, attributes: { POSITION: position, NORMAL: normal } };
  } finally { draco.destroy(mesh); draco.destroy(builder); draco.destroy(encoder); }
}
const [galleryId, ...slotArgs] = process.argv.slice(2);
const model = NEW_PREMADE_GALLERY_MODELS.find(m => m.id === galleryId);
if (!model || !slotArgs.length) throw new Error('Usage: trim-canvas-to-slot.mjs <gallery-id> <slot> [<slot> ...]');
const baseline = JSON.parse(readFileSync(new URL('./baseline-slots.json', import.meta.url), 'utf8'))[galleryId];
const file = path.resolve('apps/web-gateway/public/pre-made-models', model.modelFile);

const glb = readFileSync(file);
if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error('Not a GLB: ' + file);
const jsonLength = glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
const binStart = 20 + jsonLength + 8;
const binLength = glb.readUInt32LE(20 + jsonLength);
let bin = glb.subarray(binStart, binStart + binLength);

const canvasNodes = json.nodes.filter(node => node.name?.startsWith('NeutralCanvas_'));
if (canvasNodes.length !== baseline.length) throw new Error(`Expected ${baseline.length} canvas nodes, found ${canvasNodes.length}`);

const rad = Math.PI / 180;
function basis(slot) {
  const [x, y, z] = slot.rotation ?? [0, Math.atan2(slot.normal[0], slot.normal[1]) / rad, 0];
  const [sa, ca, sb, cb, sc, cc] = [Math.sin(x * rad), Math.cos(x * rad), Math.sin(y * rad), Math.cos(y * rad), Math.sin(z * rad), Math.cos(z * rad)];
  return {
    right: [cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc],
    up: [-cb * sc, ca * cc - sa * sb * sc, sa * cc + ca * sb * sc],
    normal: [sb, -sa * cb, ca * cb],
  };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const chunks = [];
let offset = bin.length;
function addView(buffer) {
  const padded = Buffer.concat([buffer, Buffer.alloc((4 - buffer.length % 4) % 4)]);
  chunks.push(padded);
  json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buffer.length });
  offset += padded.length;
  return json.bufferViews.length - 1;
}

for (const arg of slotArgs) {
  const index = Number(arg);
  const slot = GALLERY_ARTWORK_SLOTS[galleryId][index];
  const node = canvasNodes[index];
  if (!slot || !node) throw new Error('Unknown slot ' + arg);
  if (node.matrix || node.translation || node.rotation || node.scale) throw new Error('Canvas node has its own transform: ' + node.name);
  const primitive = json.meshes[node.mesh].primitives[0];
  if (!primitive.extensions?.KHR_draco_mesh_compression) throw new Error(`${node.name} is not Draco compressed`);
  const { right, up, normal } = basis(slot);
  // The slot centre may have been pushed along the normal; put the quad back on the original canvas plane.
  const original = baseline[index].center;
  const back = dot([original[0] - slot.center[0], original[1] - slot.center[1], original[2] - slot.center[2]], normal);
  const outline = slot.outline ?? [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  if (outline.length !== 4) throw new Error('Only four-corner slots are supported: ' + arg);
  const positions = new Float32Array(12), normals = new Float32Array(12);
  outline.forEach(([u, v], corner) => {
    for (let axis = 0; axis < 3; axis++) {
      const world = slot.center[axis] + right[axis] * u * slot.width * INSET + up[axis] * v * slot.height * INSET + normal[axis] * back;
      positions[corner * 3 + axis] = (world + model.modelOrigin[axis]) / model.modelScale;
      normals[corner * 3 + axis] = normal[axis];
    }
  });
  const columns = [0, 1, 2].map(axis => [0, 1, 2, 3].map(corner => positions[corner * 3 + axis]));
  const encoded = encodeQuad(positions, normals);
  // As elsewhere in these models, the accessors carry only counts and bounds; the data lives in the Draco view.
  json.accessors.push(
    { componentType: 5126, count: 4, type: 'VEC3', min: columns.map(c => Math.min(...c)), max: columns.map(c => Math.max(...c)) },
    { componentType: 5126, count: 4, type: 'VEC3' },
    { componentType: 5123, count: 6, type: 'SCALAR' },
  );
  const count = json.accessors.length;
  primitive.attributes = { POSITION: count - 3, NORMAL: count - 2 };
  primitive.indices = count - 1;
  primitive.extensions.KHR_draco_mesh_compression = { bufferView: addView(encoded.data), attributes: encoded.attributes };
  console.log(`${node.name} (slot ${index}) trimmed to ${(slot.width * INSET).toFixed(4)} x ${(slot.height * INSET).toFixed(4)} m`);
}

bin = Buffer.concat([bin, ...chunks]);
json.buffers[0].byteLength = bin.length;
let jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
jsonBuffer = Buffer.concat([jsonBuffer, Buffer.alloc((4 - jsonBuffer.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(12), jsonHeader = Buffer.alloc(8), binHeader = Buffer.alloc(8);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonBuffer.length + 8 + bin.length, 8);
jsonHeader.writeUInt32LE(jsonBuffer.length, 0); jsonHeader.writeUInt32LE(0x4e4f534a, 4);
binHeader.writeUInt32LE(bin.length, 0); binHeader.writeUInt32LE(0x004e4942, 4);
writeFileSync(file, Buffer.concat([header, jsonHeader, jsonBuffer, binHeader, bin]));
console.log('wrote ' + file);
