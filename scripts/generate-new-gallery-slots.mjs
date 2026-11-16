// Run with Node's --experimental-strip-types and an installation of
// @gltf-transform/cli@4.4.0 as the first argument. Reads the actual runtime GLBs.
// Overwrites new-gallery-artwork-slots.ts. Hand-corrected fixes live in scripts/slot-audit/slot-fixes.json.
// After regenerating, refresh the baseline for the regenerated galleries
// (node scripts/slot-audit/apply-fixes.mjs --refresh-baseline <gallery ...>) and rerun node scripts/slot-audit/apply-fixes.mjs.
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { NEW_PREMADE_GALLERY_MODELS } from '../packages/contracts/src/new-premade-gallery-models.ts';
const require=createRequire(path.resolve(process.argv[2], 'package.json'));
const {NodeIO}=await import(pathToFileURL(require.resolve('@gltf-transform/core')).href);
const {ALL_EXTENSIONS}=await import(pathToFileURL(require.resolve('@gltf-transform/extensions')).href);
const threeModule=await import(pathToFileURL(createRequire(new URL('../apps/web-gateway/package.json',import.meta.url)).resolve('three')).href);
const {Vector3,Matrix4,Matrix3,Euler}=threeModule.default??threeModule;
const draco=require('draco3dgltf');
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco.createDecoderModule(),'draco3d.encoder':await draco.createEncoderModule()});
const round=value=>Number(value.toFixed(6));
function hull(points){
 const unique=[...new Map(points.map(p=>[p.map(round).join(','),p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const half=items=>{const result=[];for(const point of items){while(result.length>1&&cross(result.at(-2),result.at(-1),point)<=1e-8)result.pop();result.push(point);}return result;};
 return [...half(unique).slice(0,-1),...half([...unique].reverse()).slice(0,-1)];
}
const galleries={};
for(const option of NEW_PREMADE_GALLERY_MODELS){
 const document=await io.read(path.resolve('apps/web-gateway/public/pre-made-models',option.modelFile));
 const slots=[];
 for(const node of document.getRoot().listNodes()){
  const mesh=node.getMesh();if(!mesh)continue;
  for(const primitive of mesh.listPrimitives()){
   if(!node.getName().startsWith('NeutralCanvas_')&&!primitive.getMaterial()?.getName().endsWith('__neutral_canvas'))continue;
   const position=primitive.getAttribute('POSITION'),normals=primitive.getAttribute('NORMAL');
   const matrix=new Matrix4().fromArray(node.getWorldMatrix()),normalMatrix=new Matrix3().getNormalMatrix(matrix);
   const points=Array.from({length:position.getCount()},(_,i)=>new Vector3().fromArray(position.getElement(i,[])).applyMatrix4(matrix).multiplyScalar(option.modelScale).sub(new Vector3(...option.modelOrigin)));
   const indices=primitive.getIndices()?.getArray();
   const normal=normals?new Vector3().fromArray(normals.getElement(0,[])).applyMatrix3(normalMatrix).normalize():points[indices?.[1]??1].clone().sub(points[indices?.[0]??0]).cross(points[indices?.[2]??2].clone().sub(points[indices?.[0]??0])).normalize();
   if(!normals&&normal.dot(new Vector3(-points[0].x,0,-points[0].z))<0)normal.negate();
   if(Math.hypot(normal.x,normal.z)<.5)throw Error('Canvas is not wall mounted: '+node.getName());
   const right=new Vector3(0,1,0).cross(normal).normalize(),up=normal.clone().cross(right).normalize();
   const base=points[0],coords=points.map(p=>[p.clone().sub(base).dot(right),p.clone().sub(base).dot(up)]);
   const xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);
   const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
   const width=maxX-minX,height=maxY-minY;
   const center=base.clone().addScaledVector(right,(minX+maxX)/2).addScaledVector(up,(minY+maxY)/2);
   const rotation=new Euler().setFromRotationMatrix(new Matrix4().makeBasis(right,up,normal),'XYZ').toArray().slice(0,3).map(value=>round(value*180/Math.PI));
   const length=Math.hypot(normal.x,normal.z);
   slots.push({center:center.toArray().map(round),width:round(width),height:round(height),normal:[round(normal.x/length),round(normal.z/length)],rotation,
    outline:hull(coords).map(p=>[round((p[0]-(minX+maxX)/2)/width),round((p[1]-(minY+maxY)/2)/height)])});
  }
 }
 if(option.id==='abandoned-vr-gallery'){
  for(const z of [-5,-2.5,0,2.5,5])slots.push({center:[-4.85862,1.8,z],width:1.8,height:1.5,normal:[1,0]});
  for(const x of [-2.5,0,2.5])slots.push({center:[x,1.8,-7.53879],width:1.8,height:1.5,normal:[0,1]});
  for(const x of [-2.5,0])slots.push({center:[x,1.8,7.44121],width:1.8,height:1.5,normal:[0,-1]});
 }
 if(!slots.length)throw Error('No artwork positions: '+option.id);
 galleries[option.id]=slots;console.log(option.id+': '+slots.length+' slots');
}
const lines=Object.entries(galleries).map(([id,slots])=>`  ${JSON.stringify(id)}: [\n${slots.map(slot=>'    '+JSON.stringify(slot)+',').join('\n')}\n  ],`).join('\n');
await writeFile('packages/contracts/src/new-gallery-artwork-slots.ts',`// Generated from the compressed, blanked GLBs by scripts/generate-new-gallery-slots.mjs.\n// Hand-corrected fixes live in scripts/slot-audit/slot-fixes.json. After regenerating, refresh the baseline for the regenerated galleries (node scripts/slot-audit/apply-fixes.mjs --refresh-baseline <gallery ...>) and rerun node scripts/slot-audit/apply-fixes.mjs.\nimport type { GalleryArtworkSlot } from './gallery-artwork-slots.ts';\n\nexport const NEW_GALLERY_ARTWORK_SLOTS: Record<string, readonly GalleryArtworkSlot[]> = {\n${lines}\n};\n`);
const manifestPath='apps/web-gateway/public/pre-made-models/models.json';
const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
manifest.preparedModels=NEW_PREMADE_GALLERY_MODELS.map(model=>({id:model.id,title:model.name,file:model.modelFile,thumbnailFile:model.thumbnailFile,dimensionsMeters:model.dimensionsMeters,artworkSlots:galleries[model.id].length,notes:'Blank artwork canvases; original furniture and frames retained. KTX2 ETC1S quality 128 with mipmaps; Draco position 16 bits, normal and UV 14 bits.'}));
await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n');
