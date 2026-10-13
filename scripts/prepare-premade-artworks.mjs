// Reconstruct existing calibrated painting rectangles from the original GLB atlases.
// Prepared hashes must match the reviewed manifest; models, slots and physical metadata stay unchanged.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const webRequire=createRequire(resolve(root,'apps/web-gateway/package.json'));
const THREE=await import(pathToFileURL(webRequire.resolve('three').replace(/three\.cjs$/, 'three.module.js')).href);
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {GALLERY_ARTWORK_SLOTS} from '../packages/contracts/src/gallery-artwork-slots.ts';
const require=createRequire(import.meta.url);
const dracoRequire=createRequire(webRequire.resolve('three-stdlib'));
const draco=await dracoRequire('draco3d').createDecoderModule({});
const directory=process.env.PREMADE_IMAGE_DIRECTORY??resolve(root,'apps/web-gateway/public/img/met-import');
await mkdir(directory,{recursive:true});
const manifest=JSON.parse(await readFile(resolve(root,'scripts/premade-artworks.json'),'utf8'));
const basis=await require(resolve(root,'apps/web-gateway/public/basis/basis_transcoder.js'))({wasmBinary:await readFile(resolve(root,'apps/web-gateway/public/basis/basis_transcoder.wasm'))});basis.initializeBasis();
for(const name of ['the-picture-gallery','sbhs-art-gallery']){
 const data=await readFile(resolve(root,`apps/web-gateway/public/pre-made-models/${name}.glb`));const len=data.readUInt32LE(12);const j=JSON.parse(data.subarray(20,20+len));
 const geometries=j.meshes.map(m=>m.primitives.map(p=>{
  const ext=p.extensions.KHR_draco_mesh_compression,v=j.bufferViews[ext.bufferView],start=28+len+(v.byteOffset??0);
  const decoder=new draco.Decoder(),buffer=new draco.DecoderBuffer(),mesh=new draco.Mesh();buffer.Init(new Int8Array(data.subarray(start,start+v.byteLength)),v.byteLength);
  const status=decoder.DecodeBufferToMesh(buffer,mesh);if(!status.ok())throw Error(status.error_msg());
  const geometry=new THREE.BufferGeometry();
  for(const [key,id] of Object.entries(ext.attributes)){if(!['POSITION','TEXCOORD_0'].includes(key))continue;const attr=decoder.GetAttributeByUniqueId(mesh,id),values=new draco.DracoFloat32Array();decoder.GetAttributeFloatForAllPoints(mesh,attr,values);const array=new Float32Array(values.size());for(let i=0;i<array.length;i++)array[i]=values.GetValue(i);geometry.setAttribute(key==='POSITION'?'position':'uv',new THREE.BufferAttribute(array,attr.num_components()));draco.destroy(values);}
  const faces=new draco.DracoInt32Array(),indices=new Uint32Array(mesh.num_faces()*3);for(let f=0;f<mesh.num_faces();f++){decoder.GetFaceFromMesh(mesh,f,faces);for(let k=0;k<3;k++)indices[f*3+k]=faces.GetValue(k);}geometry.setIndex(new THREE.BufferAttribute(indices,1));draco.destroy(faces);draco.destroy(mesh);draco.destroy(buffer);draco.destroy(decoder);
  const material=j.materials[p.material];const tex=material.pbrMetallicRoughness.baseColorTexture.index;geometry.userData.image=j.textures[tex].extensions.KHR_texture_basisu.source;return geometry;
 }));
 const nodes=j.nodes.map(n=>{const g=new THREE.Group();if(n.matrix)g.applyMatrix4(new THREE.Matrix4().fromArray(n.matrix));else{if(n.translation)g.position.fromArray(n.translation);if(n.rotation)g.quaternion.fromArray(n.rotation);if(n.scale)g.scale.fromArray(n.scale);}if(n.mesh!==undefined)for(const geometry of geometries[n.mesh])g.add(new THREE.Mesh(geometry));return g;});j.nodes.forEach((n,i)=>n.children?.forEach(c=>nodes[i].add(nodes[c])));
 const scene=new THREE.Group();for(const n of j.scenes[j.scene??0].nodes)scene.add(nodes[n]);scene.scale.setScalar(name==='the-picture-gallery'?20:1);scene.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(scene),center=bounds.getCenter(new THREE.Vector3());const origin=name==='the-picture-gallery'?[0.081597193,0.347876598,-0.305398758]:[center.x,bounds.min.y,center.z];scene.position.sub(new THREE.Vector3(...origin));scene.updateMatrixWorld(true);
 const meshes=[];scene.traverse(o=>{if(o.isMesh){const geo=o.geometry.clone();geo.applyMatrix4(o.matrixWorld);meshes.push({geo,image:o.geometry.userData.image});}});
 const textures=j.images.map(image=>{const view=j.bufferViews[image.bufferView],offset=28+len+(view.byteOffset??0),file=new basis.KTX2File(new Uint8Array(data.subarray(offset,offset+view.byteLength)));try{if(!file.isValid()||!file.startTranscoding())throw Error('Invalid KTX2');const width=file.getWidth(),height=file.getHeight(),rgba=new Uint8Array(file.getImageTranscodedSizeInBytes(0,0,0,13));if(!file.transcodeImage(rgba,0,0,0,13,0,-1,-1))throw Error('KTX2 decode failed');return {data:rgba,info:{width,height}};}finally{file.close();file.delete();}});
 const results=[];const records=manifest.galleries.find(g=>g.templateId===name).artworks;
 for(const [slotIndex,slot] of GALLERY_ARTWORK_SLOTS[name].entries()){
  const size=384,width=slot.width>=slot.height?size:Math.round(size*slot.width/slot.height),height=slot.height>=slot.width?size:Math.round(size*slot.height/slot.width);const out=Buffer.alloc(width*height*3,220),depths=new Float32Array(width*height).fill(-Infinity);let drawn=0;
  const [nx,nz]=slot.normal,[cx,cy,cz]=slot.center;const rx=nz,rz=-nx;
  for(const {geo,image} of meshes){const pos=geo.attributes.position.array,uv=geo.attributes.uv.array,ind=geo.index.array,tex=textures[image];
   for(let k=0;k<ind.length;k+=3){const vs=[];for(let a=0;a<3;a++){const index=ind[k+a],x=pos[index*3]-cx,y=pos[index*3+1]-cy,z=pos[index*3+2]-cz;vs.push({x:((x*rx+z*rz)/slot.width+.5)*width,y:(.5-y/slot.height)*height,d:x*nx+z*nz,u:uv[index*2],v:uv[index*2+1]});}
    if(vs.every(v=>v.d<-.18)||vs.every(v=>v.d>.3))continue;const minX=Math.max(0,Math.ceil(Math.min(...vs.map(v=>v.x)))),maxX=Math.min(width-1,Math.floor(Math.max(...vs.map(v=>v.x)))),minY=Math.max(0,Math.ceil(Math.min(...vs.map(v=>v.y)))),maxY=Math.min(height-1,Math.floor(Math.max(...vs.map(v=>v.y))));if(minX>maxX||minY>maxY)continue;
    const [a,b,c]=vs,den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(den)<1e-8)continue;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){const aa=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den,bb=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den,cc=1-aa-bb;if(aa<-.00001||bb<-.00001||cc<-.00001)continue;const d=aa*a.d+bb*b.d+cc*c.d,index=y*width+x;if(d<-.18||d>.3||d<depths[index])continue;if(depths[index]===-Infinity)drawn++;depths[index]=d;const u=aa*a.u+bb*b.u+cc*c.u,v=aa*a.v+bb*b.v+cc*c.v;const tx=Math.max(0,Math.min(tex.info.width-1,Math.round(u*(tex.info.width-1)))),ty=Math.max(0,Math.min(tex.info.height-1,Math.round(v*(tex.info.height-1))));for(let channel=0;channel<3;channel++)out[index*3+channel]=tex.data[(ty*tex.info.width+tx)*4+channel];}
   }
  }
  const coverage=drawn/(width*height);if(coverage<.99)throw Error(`Incomplete artwork surface: ${name} slot ${slotIndex}`);const record=records.find(r=>r.slotIndex===slotIndex),path=resolve(directory,record.imageUrl.split('/').at(-1));let bytes;if(record.sourceImageUrl){if(!/^https:\/\/media\.samlingar\.shm\.se\/item\/[a-fA-F0-9-]+\/large$/.test(record.sourceImageUrl))throw Error('Invalid museum host');const response=await fetch(record.sourceImageUrl,{signal:AbortSignal.timeout(30000)});if(!response.ok||new URL(response.url).hostname!=='media.samlingar.shm.se')throw Error('Museum image unavailable');const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>20_000_000)throw Error('Museum image too large');chunks.push(chunk);}bytes=await sharp(Buffer.concat(chunks),{limitInputPixels:40_000_000}).rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).jpeg({quality:90}).toBuffer();}else bytes=await sharp(out,{raw:{width,height,channels:3}}).jpeg({quality:94}).toBuffer();if(bytes.length>5_000_000)throw Error('Prepared image too large');if(createHash('sha256').update(bytes).digest('hex')!==record.imageSha256)throw Error(`Prepared bytes differ from reviewed image: ${record.sourceKey}`);await writeFile(path,bytes);results.push({slotIndex,coverage});
 }
 console.log(name,results.length,'prepared images; minimum surface coverage',Math.min(...results.map(s=>s.coverage)));
 for(const {geo} of meshes)geo.dispose();
}
