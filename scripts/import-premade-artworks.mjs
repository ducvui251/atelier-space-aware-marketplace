// Prepared images must be copied into the persistent image volume before applying imports.
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { PremadeArtworkImportRequestSchema } from '../packages/contracts/src/v1.ts';
import { GALLERY_ARTWORK_SLOTS } from '../packages/contracts/src/gallery-artwork-slots.ts';
import { importRecords } from './import-fitz-artworks.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const sources={'the-picture-gallery':'hallwyl','sbhs-art-gallery':'sbhs'};

export function validatePremadeManifest(manifest){
  if(!Array.isArray(manifest.galleries)||manifest.galleries.length!==2)throw new Error('Expected both premade galleries');
  const templates=new Set(),keys=new Set();
  return manifest.galleries.flatMap(gallery=>{
    const source=sources[gallery.templateId],slots=GALLERY_ARTWORK_SLOTS[gallery.templateId];
    if(!source||templates.has(gallery.templateId)||!Array.isArray(gallery.artworks)||gallery.artworks.length!==slots.length)throw new Error('Incomplete or duplicate gallery');
    templates.add(gallery.templateId);
    return gallery.artworks.map(({slotIndex,sourceRecordUrl,sourceImageUrl,sourceNotes,metadataOrigin,imageSha256,...payload})=>{
      const parsed=PremadeArtworkImportRequestSchema.parse(payload);
      if(!Number.isInteger(slotIndex)||!slots[slotIndex]||parsed.sourceKey!==`${source}:slot-${slotIndex}`||keys.has(parsed.sourceKey))throw new Error('Invalid or duplicate slot identity');
      keys.add(parsed.sourceKey);
      const url=new URL(sourceRecordUrl);
      if(url.protocol!=='https:'||url.username||url.password||!['samlingar.shm.se','sketchfab.com'].includes(url.hostname))throw new Error('Invalid source record');
      if(sourceImageUrl&&!/^https:\/\/media\.samlingar\.shm\.se\/item\/[a-fA-F0-9-]+\/large$/.test(sourceImageUrl))throw new Error('Invalid source image');
      if(!['sourced','generated'].includes(metadataOrigin)||typeof sourceNotes!=='string'||!sourceNotes.trim()||!/^[a-f0-9]{64}$/.test(imageSha256))throw new Error('Missing provenance or image checksum');
      return {payload:parsed,imageSha256};
    });
  });
}

export async function verifyPreparedImage(record,directory){
  const path=resolve(directory,basename(record.payload.imageUrl));
  if((await stat(path)).size>5_000_000)throw new Error('Prepared image exceeds 5 MB');
  const bytes=await readFile(path);
  if(createHash('sha256').update(bytes).digest('hex')!==record.imageSha256)throw new Error(`Image checksum mismatch: ${record.payload.sourceKey}`);
  const image=await sharp(bytes).metadata();
  if(image.format!=='jpeg'||!image.width||!image.height||image.width>2048||image.height>2048)throw new Error('Invalid prepared JPEG');
}

async function main(){
  const args=process.argv.slice(2);
  if(args.some((arg,index)=>arg!=='--apply'&&arg!=='--only'&&args[index-1]!=='--only'))throw new Error('Usage: import-premade-artworks.mjs [--apply] [--only source-key]');
  const manifest=JSON.parse(await readFile(new URL('./premade-artworks.json',import.meta.url),'utf8'));
  let records=validatePremadeManifest(manifest);
  const only=args.indexOf('--only');
  if(only!==-1)records=records.filter(record=>record.payload.sourceKey===args[only+1]);
  if(!records.length)throw new Error('No matching artwork');
  if(!args.includes('--apply')){console.log(JSON.stringify({dryRun:true,artworks:records.length,galleries:manifest.galleries.map(gallery=>({templateId:gallery.templateId,count:gallery.artworks.length}))}));return;}
  let token=process.env.ATELIER_INTERNAL_SERVICE_TOKEN;
  if(!token)token=(await readFile(resolve(root,'.env'),'utf8')).match(/^ATELIER_INTERNAL_SERVICE_TOKEN=(.+)$/m)?.[1]?.trim().replace(/^(['"])(.*)\1$/,'$2');
  if(!token)throw new Error('ATELIER_INTERNAL_SERVICE_TOKEN is required');
  const directory=process.env.PREMADE_IMAGE_DIRECTORY??resolve(root,'apps/web-gateway/public/img/met-import');
  // Verify the complete selected batch before any database write.
  for(const record of records)await verifyPreparedImage(record,directory);
  const service=(process.env.ARTIST_ARTWORK_URL??'http://localhost:4103').replace(/\/$/,'');
  const summary=await importRecords(records,async record=>{
    const response=await fetch(`${service}/v1/artist-artwork/imports/premade`,{method:'POST',headers:{'content-type':'application/json','x-service-token':token},body:JSON.stringify(record.payload),signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw new Error(`Import returned HTTP ${response.status}`);
    return response.json();
  });
  console.log(JSON.stringify(summary,null,2));
  if(summary.failed)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
