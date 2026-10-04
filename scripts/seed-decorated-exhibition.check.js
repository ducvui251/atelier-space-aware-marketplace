// Offline check for seed-decorated-exhibition.js: runs it against a fake catalog and fails on overlaps or door-zone hits.
// Usage: node scripts/seed-decorated-exhibition.check.js
const fs=require('fs');
const src=fs.readFileSync(require('path').join(__dirname,'seed-decorated-exhibition.js'),'utf8');
// fake catalog: 30 works of mixed sizes, 2 already placed on the west wall
const sizes=[[60,80],[100,70],[40,50],[200,150],[30,30],[90,120],[120,90],[75,50],[150,200],[50,70]];
const artworks=Array.from({length:30},(_,i)=>({id:'a'+i,title:'Work '+i,imageUrl:'x',widthCm:sizes[i%10][0],heightCm:sizes[i%10][1],verificationStatus:'verified'}));
const existing=[{id:'p0',artworkId:'a0',positionX:-5.41,positionZ:-2,scale:1},{id:'p1',artworkId:'a1',positionX:-5.41,positionZ:0.5,scale:1}];
const posted=[];
global.window={SEED:{slug:'demo',dryRun:false}};
global.fetch=async(path,init={})=>{const m=init.method||'GET';let body={};
 if(path==='/api/exhibitions')body={items:[{id:'e1',slug:'demo',title:'Demo',roomTemplateId:'vr-modern-gallery-room'}]};
 else if(path==='/api/exhibitions/artworks')body={items:artworks};
 else if(path.endsWith('/placements')&&m==='GET')body={items:existing};
 else if(path.endsWith('/placements')&&m==='POST'){posted.push(JSON.parse(init.body));body={};}
 return{ok:true,status:200,json:async()=>body};};
console.table=()=>{};
const out=[];console.log=(...a)=>out.push(a.join(' '));
eval(src);
setTimeout(()=>{
 console.error(out.join('\n'));
 const all=[...existing.map(p=>({x:p.positionX,z:p.positionZ,w:1*(artworks.find(a=>a.id===p.artworkId).widthCm/100)})),...posted.map(p=>{const a=artworks.find(a=>a.id===p.artworkId);return{x:p.positionX,z:p.positionZ,w:a.widthCm/100*p.scale};})];
 let bad=0;for(const side of [-1,1]){const s=all.filter(p=>Math.sign(p.x)===side).sort((a,b)=>a.z-b.z);
  for(let i=1;i<s.length;i++){const gap=(s[i].z-s[i].w/2)-(s[i-1].z+s[i-1].w/2);if(gap<0.44){bad++;console.error('OVERLAP/gap',side,gap.toFixed(2));}}
  for(const p of s){const inDoor=side<0?(p.z+p.w/2>-8.2&&p.z-p.w/2<-5.3):(p.z+p.w/2>5.3&&p.z-p.w/2<8.2);if(inDoor||Math.abs(p.z)+p.w/2>9.81){bad++;console.error('ZONE',side,p.z);}}}
 console.error('posted',posted.length,'total',all.length,'bad',bad);
 console.error('west z',all.filter(p=>p.x<0).map(p=>p.z.toFixed(1)).join(' '));
 console.error('east z',all.filter(p=>p.x>0).map(p=>p.z.toFixed(1)).join(' '));
 process.exit(bad?1:0);},300);
