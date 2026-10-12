import { readFileSync,writeFileSync,existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { validateManifest,gate,serviceNames,workspaceGraph } from './release.mjs';
const path='.runtime-logs/previous-release.json';
const local=process.env.ATELIER_PREVIOUS_LOCAL_IMAGES==='true';
if(!existsSync(path) && !local){
  console.log('Previous-release compatibility NOT VERIFIED: no earlier immutable release artifact (bootstrap only)');
}else{
  const previous=existsSync(path)?validateManifest(JSON.parse(readFileSync(path,'utf8'))):{
    images:Object.fromEntries(serviceNames(workspaceGraph()).map(service=>[service,JSON.parse(execFileSync('docker',['image','inspect',`atelier-${service}:latest`],{encoding:'utf8'}))[0].Id])),
  };
  const config=JSON.parse(readFileSync('.runtime-logs/release-test.compose.json','utf8'));
  for(const [s,image]of Object.entries(previous.images)){
    if(!image.startsWith('sha256:'))execFileSync('docker',['pull',image],{stdio:'inherit'});
    config.services[s].image=image;delete config.services[s].build;
  }
  const file='.runtime-logs/previous-release.compose.json';writeFileSync(file,JSON.stringify(config),{mode:0o600});
  try{
    execFileSync('docker',['compose','-p','atelier-release-test','-f',file,'up','-d','--no-deps','--no-build','--pull','never','--wait','--wait-timeout','240',...Object.keys(previous.images)],{stdio:'inherit'});
    await gate(file,'atelier-release-test',previous,undefined,true);
    console.log(`Previous-release compatibility passed: ${local?'existing local application image IDs (not a published release SHA)':'previous published release'} serve against the new migrated schema`);
  }finally{
    execFileSync('docker',['compose','-p','atelier-release-test','-f','.runtime-logs/release-test.compose.json','up','-d','--no-deps','--no-build','--pull','never','--wait','--wait-timeout','240',...Object.keys(previous.images)],{stdio:'inherit'});
  }
}
