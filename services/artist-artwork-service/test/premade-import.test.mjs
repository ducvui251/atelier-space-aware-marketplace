import assert from 'node:assert/strict';
import test from 'node:test';
import { PremadeArtworkImportRequestSchema } from '@atelier/contracts';

const sample={sourceKey:'hallwyl:slot-0',title:'Quiet Interior',medium:'Oil on panel',imageUrl:'/img/met-import/hallwyl-slot-0.jpg',widthCm:50,heightCm:56,year:1630,price:1500,currency:'USD',description:'Soft light crosses the quiet interior.',artist:{sourceKey:'hallwyl:artist-elias-strandvik',displayName:'Elias Strandvik',bio:'Elias Strandvik explores architecture and everyday life.',nationality:'Swedish'}};
test('premade imports accept both supported sources and reject ownership, inventory and foreign paths',()=>{
 assert.equal(PremadeArtworkImportRequestSchema.parse(sample).flatRateAmount,0);
 assert.ok(PremadeArtworkImportRequestSchema.safeParse({...sample,sourceKey:'sbhs:slot-0',imageUrl:'/img/met-import/sbhs-slot-0.jpg',artist:{...sample.artist,sourceKey:'sbhs:artist-elias-strandvik'}}).success);
 for(const patch of [{sourceKey:'other:slot-0'},{sourceKey:'hallwyl:slot-00',imageUrl:'/img/met-import/hallwyl-slot-00.jpg'},{sourceKey:'hallwyl:slot-999',imageUrl:'/img/met-import/hallwyl-slot-999.jpg'},{imageUrl:'/img/met-import/sbhs-slot-0.jpg'},{imageUrl:'/img/met-import/../../secret'},{availability:'sold'},{price:0},{metadataOrigin:'generated'},{artist:{...sample.artist,userId:'owner'}}])assert.equal(PremadeArtworkImportRequestSchema.safeParse({...sample,...patch}).success,false);
});
