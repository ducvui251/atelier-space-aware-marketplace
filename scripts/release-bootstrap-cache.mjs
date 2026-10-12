import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

const [repo, commit] = process.argv.slice(-2);
if(!repo || !isAbsolute(repo) || !/^[a-f0-9]{40}$/.test(commit??''))throw new Error('Absolute VPS checkout and release SHA required');
const manifest=JSON.parse(readFileSync(0,'utf8'));
const images=Object.values(manifest.images??{});
if(manifest.commit!==commit || !images.length || images.some(image=>typeof image!=='string' || !/^ghcr\.io\/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$/.test(image)))throw new Error('Invalid bootstrap release manifest');
const state=join(repo,'.runtime-logs','releases');
const baseline=existsSync(join(state,'current.json')), config=existsSync(join(state,'current.compose.json'));
if(baseline!==config)throw new Error('Incomplete rollback baseline; bootstrap cache preparation refused');
if(baseline){
  console.log('Digest baseline exists; normal deployment pulls only affected images.');
}else{
  const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8'});
  const root=docker('info','--format','{{.DockerRootDir}}').trim();
  const disk=docker('run','--rm','--network','none','--read-only','--pull','never','--entrypoint','df','--mount',`type=bind,src=${root},dst=/docker-data,readonly`,'postgres:16-alpine','-Pk','/docker-data');
  const available=Number(disk.trim().split('\n')[1]?.trim().split(/\s+/)[3]);
  if(!Number.isFinite(available) || available<8388608)throw new Error('Initial image cache requires at least 8 GiB free; no images pruned');
  for(const image of images)execFileSync('docker',['pull',image],{stdio:'inherit'});
  console.log('Initial tested image cache prepared; existing checkout, containers and volumes unchanged.');
}
