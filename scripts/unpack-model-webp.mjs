import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const [source, target] = process.argv.slice(2);
const file = readFileSync(source);
const jsonSize = file.readUInt32LE(12);
const doc = JSON.parse(file.toString('utf8', 20, 20 + jsonSize));
const chunks = [file.subarray(28 + jsonSize)];
let offset = chunks[0].length;
for (const image of doc.images ?? []) {
  if (image.mimeType !== 'image/webp') continue;
  const view = doc.bufferViews[image.bufferView];
  const start = view.byteOffset ?? 0;
  const png = await sharp(chunks[0].subarray(start, start + view.byteLength)).png().toBuffer();
  const padding = Buffer.alloc((4 - offset % 4) % 4);
  chunks.push(padding, png);
  offset += padding.length;
  image.bufferView = doc.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: png.length }) - 1;
  image.mimeType = 'image/png';
  offset += png.length;
}
for (const texture of doc.textures ?? []) {
  if (!texture.extensions?.EXT_texture_webp) continue;
  texture.source = texture.extensions.EXT_texture_webp.source;
  delete texture.extensions.EXT_texture_webp;
}
for (const key of ['extensionsUsed', 'extensionsRequired']) {
  if (doc[key]) doc[key] = doc[key].filter((name) => name !== 'EXT_texture_webp');
}
doc.buffers[0].byteLength = offset;
const json = Buffer.from(JSON.stringify(doc));
const jsonChunk = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
const binary = Buffer.concat([...chunks, Buffer.alloc((4 - offset % 4) % 4)]);
const header = Buffer.alloc(20);
header.write('glTF'); header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + jsonChunk.length + binary.length, 8);
header.writeUInt32LE(jsonChunk.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
const binaryHeader = Buffer.alloc(8);
binaryHeader.writeUInt32LE(binary.length); binaryHeader.writeUInt32LE(0x004e4942, 4);
writeFileSync(target, Buffer.concat([header, jsonChunk, binaryHeader, binary]));
