import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {validatePremadeManifest,verifyPreparedImage} from './import-premade-artworks.mjs';

const manifest=JSON.parse(await readFile(new URL('./premade-artworks.json',import.meta.url),'utf8'));
test('both complete galleries validate with provenance stripped from catalog payloads',()=>{
 const records=validatePremadeManifest(manifest);
 assert.equal(records.length,196);
 assert.equal(new Set(records.map(record=>record.payload.sourceKey)).size,196);
 for(const record of records){assert.ok(record.payload.artist.bio.length>30);assert.equal(record.payload.price,1500);assert.equal(Object.hasOwn(record.payload,'metadataOrigin'),false);assert.equal(Object.hasOwn(record.payload,'sourceNotes'),false);}
 for(const change of [m=>m.galleries.push(m.galleries[0]),m=>m.galleries[0].artworks.pop(),m=>m.galleries[0].artworks[1].sourceKey=m.galleries[0].artworks[0].sourceKey,m=>m.galleries[0].artworks[0].sourceRecordUrl='http://localhost/private']){const bad=structuredClone(manifest);change(bad);assert.throws(()=>validatePremadeManifest(bad));}
});
test('prepared JPEG bytes must match their reviewed checksum before importing',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'atelier-premade-'));
 try{
  const bytes=await sharp({create:{width:4,height:3,channels:3,background:'blue'}}).jpeg().toBuffer();
  const record={payload:{sourceKey:'sbhs:slot-0',imageUrl:'/img/met-import/sbhs-slot-0.jpg'},imageSha256:createHash('sha256').update(bytes).digest('hex')};
  await writeFile(join(directory,'sbhs-slot-0.jpg'),bytes);await verifyPreparedImage(record,directory);
  await assert.rejects(verifyPreparedImage({...record,imageSha256:'0'.repeat(64)},directory),/checksum/);
 }finally{await rm(directory,{recursive:true,force:true});}
});
