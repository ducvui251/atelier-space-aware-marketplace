// Generate UV masks for the measured artwork slots without modifying source GLBs.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { GALLERY_ARTWORK_SLOTS } from '../packages/contracts/src/gallery-artwork-slots.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const webRequire = createRequire(resolve(root, 'apps/web-gateway/package.json'));
const THREE = await import(pathToFileURL(webRequire.resolve('three').replace(/three\.cjs$/, 'three.module.js')).href);
const draco = await createRequire(webRequire.resolve('three-stdlib'))('draco3d').createDecoderModule({});
const directory = resolve(root, 'apps/web-gateway/public/pre-made-models/painting-masks');
await mkdir(directory, { recursive: true });
const manifest = {};

function clip(polygon, axis, bound, sign) {
  const output = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const da = (a[axis] - bound) * sign, db = (b[axis] - bound) * sign;
    if (da >= 0) output.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      output.push(Object.fromEntries(['x', 'y', 'z', 'u', 'v'].map(key => [key, a[key] + t * (b[key] - a[key])])));
    }
  }
  return output;
}

for (const template of ['the-picture-gallery', 'sbhs-art-gallery']) {
  const data = await readFile(resolve(root, `apps/web-gateway/public/pre-made-models/${template}.glb`));
  const length = data.readUInt32LE(12), gltf = JSON.parse(data.subarray(20, 20 + length));
  const geometries = gltf.meshes.map(mesh => mesh.primitives.map(primitive => {
    const extension = primitive.extensions.KHR_draco_mesh_compression;
    const view = gltf.bufferViews[extension.bufferView], start = 28 + length + (view.byteOffset ?? 0);
    const decoder = new draco.Decoder(), buffer = new draco.DecoderBuffer(), mesh = new draco.Mesh();
    buffer.Init(new Int8Array(data.subarray(start, start + view.byteLength)), view.byteLength);
    const status = decoder.DecodeBufferToMesh(buffer, mesh);
    if (!status.ok()) throw Error(status.error_msg());
    const geometry = new THREE.BufferGeometry();
    for (const key of ['POSITION', 'TEXCOORD_0']) {
      const attribute = decoder.GetAttributeByUniqueId(mesh, extension.attributes[key]), values = new draco.DracoFloat32Array();
      decoder.GetAttributeFloatForAllPoints(mesh, attribute, values);
      const array = Float32Array.from({ length: values.size() }, (_, i) => values.GetValue(i));
      geometry.setAttribute(key === 'POSITION' ? 'position' : 'uv', new THREE.BufferAttribute(array, attribute.num_components()));
      draco.destroy(values);
    }
    const face = new draco.DracoInt32Array(), indices = new Uint32Array(mesh.num_faces() * 3);
    for (let i = 0; i < mesh.num_faces(); i++) { decoder.GetFaceFromMesh(mesh, i, face); for (let k = 0; k < 3; k++) indices[i * 3 + k] = face.GetValue(k); }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.userData.materialIndex = primitive.material;
    for (const item of [face, mesh, buffer, decoder]) draco.destroy(item);
    return geometry;
  }));
  const nodes = gltf.nodes.map(node => {
    const group = new THREE.Group();
    if (node.matrix) group.applyMatrix4(new THREE.Matrix4().fromArray(node.matrix));
    else { if (node.translation) group.position.fromArray(node.translation); if (node.rotation) group.quaternion.fromArray(node.rotation); if (node.scale) group.scale.fromArray(node.scale); }
    if (node.mesh !== undefined) for (const geometry of geometries[node.mesh]) group.add(new THREE.Mesh(geometry));
    return group;
  });
  gltf.nodes.forEach((node, i) => node.children?.forEach(child => nodes[i].add(nodes[child])));
  const scene = new THREE.Group();
  for (const index of gltf.scenes[gltf.scene ?? 0].nodes) scene.add(nodes[index]);
  scene.scale.setScalar(template === 'the-picture-gallery' ? 20 : 1);
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene), center = bounds.getCenter(new THREE.Vector3());
  scene.position.sub(new THREE.Vector3(...(template === 'the-picture-gallery' ? [0.081597193, 0.347876598, -0.305398758] : [center.x, bounds.min.y, center.z])));
  scene.updateMatrixWorld(true);
  const polygons = gltf.materials.map(() => []), coveredSlots = new Set();
  scene.traverse(node => {
    if (!node.isMesh) return;
    const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld), positions = geometry.attributes.position, uv = geometry.attributes.uv, indices = geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const vertices = Array.from(indices.subarray(i, i + 3), index => ({ x: positions.getX(index), y: positions.getY(index), z: positions.getZ(index), u: uv.getX(index), v: uv.getY(index) }));
      for (const [slotIndex, slot] of GALLERY_ARTWORK_SLOTS[template].entries()) {
        let polygon = vertices.map(point => {
          const x = point.x - slot.center[0], y = point.y - slot.center[1], z = point.z - slot.center[2];
          return { x: x * slot.normal[1] - z * slot.normal[0], y, z: x * slot.normal[0] + z * slot.normal[1], u: point.u, v: point.v };
        });
        if (polygon.every(p => p.x < -slot.width / 2) || polygon.every(p => p.x > slot.width / 2) || polygon.every(p => p.y < -slot.height / 2) || polygon.every(p => p.y > slot.height / 2) || polygon.every(p => p.z < -0.18) || polygon.every(p => p.z > 0.3)) continue;
        for (const [axis, bound, sign] of [['x', -slot.width / 2, 1], ['x', slot.width / 2, -1], ['y', -slot.height / 2, 1], ['y', slot.height / 2, -1], ['z', -0.18, 1], ['z', 0.3, -1]]) polygon = clip(polygon, axis, bound, sign);
        if (polygon.length < 3) continue;
        polygons[node.geometry.userData.materialIndex].push(polygon.map(p => `${(p.u * 4096).toFixed(3)},${(p.v * 4096).toFixed(3)}`).join(' '));
        coveredSlots.add(slotIndex);
      }
    }
    geometry.dispose();
  });
  if (coveredSlots.size !== GALLERY_ARTWORK_SLOTS[template].length) throw Error(`Missing artwork slots in ${template}`);
  manifest[template] = {};
  for (const [index, paths] of polygons.entries()) {
    if (!paths.length) continue;
    const file = `${template}-${index}.png`;
    const size = template === 'the-picture-gallery' ? 2048 : 1024;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 4096 4096"><rect width="4096" height="4096" fill="black"/><g fill="white" stroke="white" stroke-width="1">${paths.map(points => `<polygon points="${points}"/>`).join('')}</g></svg>`;
    await sharp(Buffer.from(svg), { limitInputPixels: false }).greyscale().png().toFile(resolve(directory, file));
    manifest[template][gltf.materials[index].name] = `/pre-made-models/painting-masks/${file}`;
  }
  for (const mesh of geometries) for (const geometry of mesh) geometry.dispose();
  console.log(`${template}: ${coveredSlots.size} artwork slots, ${Object.keys(manifest[template]).length} material masks`);
}
await writeFile(resolve(root, 'apps/web-gateway/src/components/spatial/premade-painting-masks.json'), JSON.stringify(manifest, null, 2) + '\n');
