import { execFileSync } from 'node:child_process';
import { mkdirSync,writeFileSync } from 'node:fs';
import { serviceNames, workspaceGraph } from './release.mjs';

const [command,repository,commit]=process.argv.slice(2);
if(!/^(ghcr\.io|localhost:15000)\/[a-z0-9._/-]+$/.test(repository??'') || !/^[a-f0-9]{40}$/.test(commit??''))throw new Error('Registry repository and full commit required');
const run=(exe,args)=>execFileSync(exe,args,{stdio:'inherit'});
const names=serviceNames(workspaceGraph());
mkdirSync('.runtime-logs',{recursive:true});
const overlay='.runtime-logs/release-images.json';
writeFileSync(overlay,JSON.stringify({services:Object.fromEntries(names.map(s=>[s,{image:`${repository}/${s}:${commit}`}]))}));
const compose=['compose','-p','atelier-release-test','-f','docker-compose.yml','-f','docker-compose.release-test.yml','-f',overlay];
if(command==='build')run('docker',[...compose,'build','--build-arg',`RELEASE_COMMIT=${commit}`,'--build-arg',`RELEASE_SOURCE=${repository.startsWith('ghcr.io/')?'https://github.com/'+repository.slice(8):'local-worktree'}`]);
else if(command==='test'){
  run('docker',[...compose,'pull','postgres','message-broker']);
  run('docker',[...compose,'up','-d','--no-build','--pull','never','--wait','--wait-timeout','240']);
  run(process.execPath,['scripts/release.mjs','smoke','.runtime-logs/release-test.compose.json','atelier-release-test']);
  run('docker',[...compose,'exec','-T','web-gateway','node','-e',"const fs=require('node:fs');function check(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name==='node_modules'||e.name==='.next')continue;const p=dir+'/'+e.name;if(e.isDirectory())check(p);else if(/^\\.env($|\\.)/.test(e.name)&&e.name!=='.env.example')throw new Error('Local environment file included in image');}}for(const dir of ['/app/apps','/app/services','/app/packages'])check(dir);console.log('Image privacy passed: local environment files excluded');"]);
}else if(command==='publish'){
  for(const service of names)run('docker',['push',`${repository}/${service}:${commit}`]);
  run(process.execPath,['scripts/release.mjs','manifest',commit,repository,'.runtime-logs/release-manifest.json']);
}else if(command==='config'){
  const config=execFileSync('docker',[...compose,'config','--format','json'],{encoding:'utf8'});
  writeFileSync('.runtime-logs/release-test.compose.json',config,{mode:0o600});
  writeFileSync('.runtime-logs/release-integration.json',JSON.stringify({services:{tests:{image:`${repository}/commerce-service:${commit}`,build:null}}}));
}else if(command==='down')run('docker',[...compose,'down','-v']);
else throw new Error('Use build/config/test/publish/down');
