// Add reviewed neutral canvas surfaces without changing room, frame or furniture geometry.
// Dependencies are resolved from an explicitly supplied glTF Transform installation.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const [dependencyFolder, input, output, panelFile] = process.argv.slice(2);
if (!dependencyFolder || !input || !output) throw new Error('Usage: node prepare-gallery-canvases.mjs <dependency-folder> <input.glb> <output.glb> [panels.json]');
const require = createRequire(path.resolve(dependencyFolder, 'package.json'));
const { NodeIO } = await import(pathToFileURL(require.resolve('@gltf-transform/core')).href);
const { ALL_EXTENSIONS } = await import(pathToFileURL(require.resolve('@gltf-transform/extensions')).href);
const { prune } = await import(pathToFileURL(require.resolve('@gltf-transform/functions')).href);
const draco = require('draco3dgltf');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco.createDecoderModule(),
  'draco3d.encoder': await draco.createEncoderModule(),
});
const document = await io.read(input);
const root = document.getRoot();
if (root.listNodes().some(node => node.getName().startsWith('NeutralCanvas_'))) {
  throw new Error('Input already contains neutral canvas panels. Use the original model or its texture-only intermediate.');
}
const sourceName = path.basename(input).replace(/-(?:textures|clean|source)(?=\.glb$)/, '');
const materialRules = JSON.parse(await readFile(new URL('./new-gallery-materials.json', import.meta.url), 'utf8'));
const paintingMaterials = new Set(materialRules[sourceName] ?? []);
let replaced = 0;
for (const material of root.listMaterials()) {
  if (!paintingMaterials.has(material.getName())) continue;
  material.setBaseColorTexture(null).setEmissiveTexture(null).setNormalTexture(null)
    .setOcclusionTexture(null).setMetallicRoughnessTexture(null)
    .setBaseColorFactor([.638, .597, .527, 1]).setEmissiveFactor([0, 0, 0])
    .setMetallicFactor(0).setRoughnessFactor(1).setName(material.getName()+'__neutral_canvas');
  replaced++;
}
const panelGroups = panelFile ? JSON.parse(await readFile(panelFile, 'utf8')) : [];
const group = panelGroups.find(group => group.file === sourceName);
const buffer = root.listBuffers()[0] ?? document.createBuffer();
const material = group?.panels.length ? document.createMaterial('NeutralCanvasBacking')
  .setBaseColorFactor([.638, .597, .527, 1]).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true) : null;
for (const panel of group?.panels ?? []) {
  const count = panel.positions.length;
  const indices = [];
  for (let i = 1; i < count-1; i++) indices.push(0, i+1, i);
  const positions = document.createAccessor().setType('VEC3').setArray(new Float32Array(panel.positions.flat())).setBuffer(buffer);
  const normals = document.createAccessor().setType('VEC3').setArray(new Float32Array(Array.from({length:count},()=>panel.normal).flat())).setBuffer(buffer);
  const indexAccessor = document.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer);
  const primitive = document.createPrimitive().setAttribute('POSITION', positions).setAttribute('NORMAL', normals).setIndices(indexAccessor).setMaterial(material);
  const mesh = document.createMesh(panel.name).addPrimitive(primitive);
  const node = document.createNode(panel.name).setMesh(mesh).setExtras({purpose:'neutral-canvas', sourceView:panel.reviewView});
  for (const scene of root.listScenes()) scene.addChild(node);
}
await document.transform(prune());
await io.write(output, document);
console.log(JSON.stringify({input, output, replacedMaterials:replaced, canvasPanels:group?.panels.length ?? 0}));
