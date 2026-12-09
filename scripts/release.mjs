import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, renameSync, rmSync, rmdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const json = path => JSON.parse(readFileSync(path,'utf8'));
const run = (command,args,options={}) => execFileSync(command,args,{encoding:'utf8',stdio:['ignore','pipe','inherit'],...options}).trim();
const docker = (...args) => run('docker',args);
const bash = process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'bash';
const save = (path,value) => {
  writeFileSync(path+'.tmp',JSON.stringify(value,null,2)+'\n',{mode:0o600});
  renameSync(path+'.tmp',path);
};
export function workspaceGraph() {
  return ['packages','services','apps'].flatMap(root=>readdirSync(root).filter(name=>existsSync(`${root}/${name}/package.json`)).map(name=>{
    const dir=`${root}/${name}`, pkg=json(`${dir}/package.json`);
    return {dir,name:pkg.name.replace('@atelier/',''),dependencies:Object.keys({...pkg.dependencies,...pkg.devDependencies,...pkg.optionalDependencies}).filter(d=>d.startsWith('@atelier/')).map(d=>d.replace('@atelier/',''))};
  }));
}
export const EXTERNAL_SERVICES = {'ai-classification-service':{dir:'services/ai-classification-service',paths:['infra/Dockerfile.ai-service'],port:4109,probes:['/health']}};
export const serviceNames = graph => [...graph.filter(p=>p.dir.startsWith('services/') || p.dir==='apps/web-gateway').filter(p=>p.name!=='ai-service').map(p=>p.name),...Object.entries(EXTERNAL_SERVICES).filter(([,s])=>existsSync(s.dir)).map(([name])=>name)].sort();
export function affectedServices(paths,graph=workspaceGraph()) {
  const all=serviceNames(graph), node=all.filter(s=>!EXTERNAL_SERVICES[s]);
  if(paths.some(p=>/^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.dockerignore|docker-compose[^/]*\.yml|scripts\/(release|apply-migrations)|supabase\/migrations\/)/.test(p)))return all;
  const changed=new Set([...(paths.some(p=>/^infra\/Dockerfile(\.(?!ai-service$)[^/]*)?$/.test(p))?node:[]),...graph.filter(pkg=>paths.some(p=>p===pkg.dir || p.startsWith(pkg.dir+'/'))).map(pkg=>pkg.name)]);
  let count;
  do {count=changed.size;for(const pkg of graph)if(pkg.dependencies.some(d=>changed.has(d)))changed.add(pkg.name);}while(count!==changed.size);
  for(const [name,s] of Object.entries(EXTERNAL_SERVICES))if(paths.some(p=>p===s.dir || p.startsWith(s.dir+'/') || s.paths.includes(p)))changed.add(name);
  return all.filter(s=>changed.has(s));
}
export const LEGACY_OPTIONAL_SERVICES = ['ai-classification-service'];
export function validateManifest(manifest,names=serviceNames(workspaceGraph()),test=false,optional=[]) {
  if(manifest.version!==1 || !/^[a-f0-9]{40}$/.test(manifest.commit) || !/^[a-f0-9]{64}$/.test(manifest.configVersion))throw new Error('Invalid release revision/config version');
  if(!/^[a-f0-9]{64}$/.test(manifest.gatewayBuildConfigVersion))throw new Error('Gateway build configuration hash required');
  if(!manifest.images || Object.keys(manifest.images).sort().join()!==[...names].sort().join() && Object.keys(manifest.images).sort().join()!==names.filter(n=>!optional.includes(n)).sort().join())throw new Error('Manifest must contain exactly all application services');
  const pattern=test?/^(ghcr\.io|localhost:15000)\/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$/:/^ghcr\.io\/[a-z0-9._/-]+@sha256:[a-f0-9]{64}$/;
  for(const [name,image]of Object.entries(manifest.images))if(!pattern.test(image))throw new Error(`Immutable registry digest required: ${name}`);
  return manifest;
}
export function mergeManifest(previous,next,affected) {
  return {...next,gatewayBuildConfigVersion:affected.includes('web-gateway')?next.gatewayBuildConfigVersion:previous.gatewayBuildConfigVersion,images:Object.fromEntries(Object.keys(next.images).map(s=>[s,affected.includes(s)||previous.images[s]===undefined?next.images[s]:previous.images[s]]))};
}
const imageEnvironment=image=>Object.fromEntries(image.Config.Env.map(value=>[value.slice(0,value.indexOf('=')),value.slice(value.indexOf('=')+1)]));
export function validateGatewayImage(image) {
  const env=imageEnvironment(image);
  if(!env.NEXT_PUBLIC_SUPABASE_URL || !(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY))throw new Error('Gateway image lacks build-time Supabase configuration');
}
function gatewayBuildHash(image) {
  const env=imageEnvironment(image);
  return createHash('sha256').update(JSON.stringify(['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','NEXT_PUBLIC_SUPABASE_ANON_KEY'].map(key=>env[key]??''))).digest('hex');
}
export function requiredDependencies(config,selected) {
  const dependencies=new Set();
  const visit=service=>{for(const name of Object.keys(config.services[service]?.depends_on??{}))if(!dependencies.has(name)){dependencies.add(name);visit(name);}};
  for(const service of selected)visit(service);
  return [...dependencies].sort();
}
export function configurationHash(sources) {
  const hash=createHash('sha256');
  for(const source of sources)hash.update(source.replace(/\r\n/g,'\n'));
  return hash.digest('hex');
}
function configVersion() {
  return configurationHash(['docker-compose.yml','docker-compose.production.yml','docker-compose.observability.yml','docker-compose.telemetry.yml','scripts/release.mjs','scripts/apply-migrations.sh'].map(path=>readFileSync(path,'utf8')));
}
function inspect(container){return JSON.parse(docker('inspect',container))[0];}
function compose(file,project,...args){return docker('compose','-p',project,'-f',file,...args);}
export function httpPort(service,environment) {
  if(EXTERNAL_SERVICES[service])return EXTERNAL_SERVICES[service].port;
  const key=service.replace(/-service$/,'').replaceAll('-','_').toUpperCase()+'_PORT';
  const port=service==='web-gateway'?3000:Number(environment[key]);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error(`Missing HTTP port: ${service}`);
  return port;
}
export function requireServices(config,names,label){
  const missing=names.filter(s=>!config?.services?.[s]);
  if(missing.length)throw new Error(`${label} lacks service: ${missing.join(', ')}`);
}
export function imageInspectPlatform(container) {
  if(!container.ImageManifestDescriptor)return [];
  const platform=container.ImageManifestDescriptor.platform;
  if(!platform || ![platform.os,platform.architecture].every(part=>typeof part==='string' && /^[a-z0-9_]+$/.test(part)) || (platform.variant && !/^[a-z0-9_]+$/.test(platform.variant)))throw new Error('Container image platform missing or invalid');
  return ['--platform',[platform.os,platform.architecture,platform.variant].filter(Boolean).join('/')];
}
export function imageMatchesContainer(container,image) {
  const descriptor=container.ImageManifestDescriptor;
  if(!descriptor)return container.Image===image.Id;
  // Containerd reports a config ID on containers and a manifest ID on images.
  return /^sha256:[a-f0-9]{64}$/.test(descriptor.digest??'') &&
    ['application/vnd.oci.image.manifest.v1+json','application/vnd.docker.distribution.manifest.v2+json'].includes(image.Descriptor?.mediaType) &&
    descriptor.digest===image.Descriptor.digest;
}
// The AI image has curl and python but no node; /health answers 200 with status "loading" until models are ready, so the body is checked.
export function probeArgs(service,port,path) {
  if(EXTERNAL_SERVICES[service])return ['sh','-c',`curl -fsS --max-time 10 http://127.0.0.1:${port}${path} | python -c 'import json,sys;sys.exit(0 if json.load(sys.stdin).get("status")=="ok" else 1)'`];
  return ['node','-e',`fetch('http://127.0.0.1:${port}${path}',{headers:{'x-service-token':process.env.ATELIER_INTERNAL_SERVICE_TOKEN},signal:AbortSignal.timeout(10000)}).then(async r=>{if(!r.ok)process.exit(1);const body=await r.json();if('${path}'==='/api/health' && body.status!=='ok')process.exit(1);}).catch(()=>process.exit(1))`];
}
export async function gate(file,project,manifest,httpsUrl,test) {
  const config=JSON.parse(compose(file,project,'config','--format','json'));
  for(const [service,image]of Object.entries(manifest.images)) {
    const id=compose(file,project,'ps','-q',service);
    if(!id)throw new Error(`Missing service: ${service}`);
    const actual=inspect(id), expected=JSON.parse(docker('image','inspect',...imageInspectPlatform(actual),image))[0];
    if(!imageMatchesContainer(actual,expected) || actual.Config.Image!==image || actual.State.Health?.Status!=='healthy')throw new Error(`Digest/health mismatch: ${service}`);
    if(service==='web-gateway' && manifest.gatewayBuildConfigVersion && gatewayBuildHash(expected)!==manifest.gatewayBuildConfigVersion)throw new Error('Gateway build configuration mismatch');
    if(service==='web-gateway' && !test)validateGatewayImage(expected);
    const port=httpPort(service,config.services[service].environment);
    const paths=EXTERNAL_SERVICES[service]?[...EXTERNAL_SERVICES[service].probes]:service==='web-gateway'?['/api/health','/api/artworks']:['/health','/ready'];
    if(service==='artist-artwork-service')paths.push('/v1/artist-artwork/artworks');
    if(service==='catalog-discovery-service')paths.push('/v1/catalog/artworks');
    for(const path of paths)compose(file,project,'exec','-T',service,...probeArgs(service,port,path));
    console.log(`Verified digest, health/readiness: ${service}`);
  }
  if(!test){
    const url=new URL(httpsUrl);if(url.protocol!=='https:')throw new Error('Public HTTPS URL required');
    for(const path of ['/api/health','/api/artworks']){
      const response=await fetch(new URL(path,url),{signal:AbortSignal.timeout(15000),redirect:'error'});
      if(!response.ok)throw new Error(`HTTPS gate failed: ${path}`);const body=await response.json();if(path==='/api/health' && body.status!=='ok')throw new Error('HTTPS gateway degraded');
    }
    console.log('HTTPS and public business read passed');
  }
}
function snapshot(manifest,path,project,test,observability=false){
  writeFileSync(path+'.images.json',JSON.stringify({services:Object.fromEntries(Object.entries(manifest.images).map(([s,image])=>[s,{image,build:null}]))}));
  const args=['compose','-p',project,'-f','docker-compose.yml'];
  if(!test)args.push('-f','docker-compose.production.yml');
  else args.push('-f','docker-compose.release-test.yml');
  if(observability)args.push('-f','docker-compose.telemetry.yml','-f','docker-compose.observability.yml','--profile','observability');
  args.push('-f',path+'.images.json','config','--format','json');
  try{save(path,JSON.parse(docker(...args)));}finally{rmSync(path+'.images.json');}
}
async function deploy(manifestPath,state,project,httpsUrl,test=false){
  if(test && project!=='atelier-release-test')throw new Error('Test deployment requires isolated project');
  const next=validateManifest(json(manifestPath),undefined,test);
  mkdirSync(state,{recursive:true,mode:0o700});
  const lock=resolve(state,'deploy.lock');mkdirSync(lock); // Fail closed for concurrent deployments.
  try {
    const current=resolve(state,'current.json'), currentConfig=resolve(state,'current.compose.json');
    if(!existsSync(current)||!existsSync(currentConfig))throw new Error('No rollback baseline; adopt a verified initial digest release first');
    const old=validateManifest(json(current),undefined,test,LEGACY_OPTIONAL_SERVICES);
    if(!test){
      if(run('git',['rev-parse','HEAD'])!==next.commit || run('git',['status','--porcelain']))throw new Error('Deployment checkout must match release SHA with no local edits');
      if(next.configVersion!==configVersion())throw new Error('Release config hash does not match deployment checkout');
      const configs=json(currentConfig);
      for(const [name,service]of Object.entries(configs.services))for(const port of service.ports??[]){
        if(!['web-gateway','grafana'].includes(name) || port.host_ip!=='127.0.0.1')throw new Error('Existing production ports must be hardened before independent app deployment');
      }
      run(bash,['scripts/release-preflight.sh'],{env:{...process.env,COMPOSE_PROJECT_NAME:project,COMPOSE_FILE:currentConfig}});
      run(process.execPath,['scripts/audit-production-ports.mjs',project]);
    }
    let paths;
    try{paths=run('git',['diff','--name-only',old.commit,next.commit]).split('\n');}catch{paths=['docker-compose.yml'];}
    let affected=affectedServices(paths);
    if(old.configVersion!==next.configVersion)affected=serviceNames(workspaceGraph());
    if(old.gatewayBuildConfigVersion!==next.gatewayBuildConfigVersion && !affected.includes('web-gateway'))affected.push('web-gateway');
    const merged=mergeManifest(old,next,affected);
    let selected=affected.filter(s=>merged.images[s]!==old.images[s] || old.configVersion!==next.configVersion);
    // Keep old config (including secrets) privately so rollback also restores runtime configuration.
    await gate(currentConfig,project,old,httpsUrl,test);
    const previousConfig=json(currentConfig);
    const candidate=resolve(state,'candidate.compose.json');snapshot(merged,candidate,project,test,'otel-collector' in previousConfig.services);
    requireServices(previousConfig,Object.keys(merged.images),'Baseline compose config');
    const runtime=service=>JSON.stringify(Object.fromEntries(Object.entries(service).filter(([key])=>!['image','build'].includes(key)).sort(([a],[b])=>a.localeCompare(b))));
    const candidateConfig=json(candidate);
    selected=[...new Set([...selected,...Object.keys(merged.images).filter(s=>runtime(previousConfig.services[s])!==runtime(candidateConfig.services[s]))])].sort();
    for(const service of selected)docker('pull',merged.images[service]);
    const unchanged=Object.fromEntries(Object.keys(old.images).filter(s=>!selected.includes(s)).map(s=>[s,compose(currentConfig,project,'ps','-q',s)]));
    const config=JSON.parse(compose(candidate,project,'config','--format','json'));
    for(const dependency of requiredDependencies(config,selected)){
      const id=compose(currentConfig,project,'ps','-q',dependency);
      if(!id || inspect(id).State.Health?.Status!=='healthy')throw new Error(`Unhealthy dependency: ${dependency}`);
    }
    if(!test)run(bash,['scripts/apply-migrations.sh'],{env:{...process.env,COMPOSE_PROJECT_NAME:project,COMPOSE_FILE:currentConfig}});
    save(resolve(state,'previous.json'),old);save(resolve(state,'previous.compose.json'),json(currentConfig));
    try {
      if(selected.length)compose(candidate,project,'up','-d','--no-deps','--no-build','--pull','never','--wait','--wait-timeout','180',...selected);
      await gate(candidate,project,merged,httpsUrl,test);
      for(const [s,id]of Object.entries(unchanged))if(compose(candidate,project,'ps','-q',s)!==id)throw new Error(`Unrelated container changed: ${s}`);
    } catch(error) {
      console.error(`Deployment gate failed; restoring previous digests: ${error.message}`);
      if(selected.length)compose(currentConfig,project,'up','-d','--no-deps','--no-build','--pull','never','--wait','--wait-timeout','180',...selected);
      await gate(currentConfig,project,old,httpsUrl,test);
      console.error('Rollback verified; previous release remains current');throw error;
    }
    renameSync(candidate,currentConfig);save(current,merged);
    console.log(`Release passed: ${merged.commit}; updated ${selected.join(',')||'none'}; unrelated containers preserved`);
  }finally{rmdirSync(lock);}
}
async function main(){
  const [command,...args]=process.argv.slice(2);
  if(command==='names')console.log(serviceNames(workspaceGraph()).join(' '));
  else if(command==='smoke'){
    const [file,project]=args,config=JSON.parse(compose(file,project,'config','--format','json'));
    await gate(file,project,{images:Object.fromEntries(serviceNames(workspaceGraph()).map(s=>[s,config.services[s].image]))},undefined,true);
    console.log('Release image smoke passed: digests/IDs, readiness and public business reads');
  }else if(command==='manifest'){
    const [commit,repository,path]=args, images={};
    for(const service of serviceNames(workspaceGraph())){
      const tag=`${repository}/${service}:${commit}`;
      const built=JSON.parse(docker('image','inspect',tag))[0];
      if(built.Config.Labels?.['org.opencontainers.image.revision']!==commit)throw new Error(`Image revision mismatch: ${service}`);
      images[service]=built.RepoDigests.find(ref=>ref.startsWith(repository+'/'+service+'@'));
    }
    const gatewayBuildConfigVersion=gatewayBuildHash(JSON.parse(docker('image','inspect',images['web-gateway']))[0]);
    save(path,validateManifest({version:1,commit,configVersion:configVersion(),gatewayBuildConfigVersion,images},undefined,repository.startsWith('localhost:15000/')));
  }else if(command==='prepare'){
    const [path,config,project]=args,test=process.env.ATELIER_RELEASE_TEST==='true';
    const manifest=validateManifest(json(path),undefined,test);
    if(test && project!=='atelier-release-test')throw new Error('Invalid test project');
    if(!test && (run('git',['rev-parse','HEAD'])!==manifest.commit || manifest.configVersion!==configVersion()))throw new Error('Bootstrap checkout/config must match manifest');
    mkdirSync(resolve(config,'..'),{recursive:true,mode:0o700});
    snapshot(manifest,config,project,test,process.env.ATELIER_RELEASE_OBSERVABILITY==='true');
    console.log('Private digest Compose config prepared; no running containers changed');
  }else if(command==='adopt'){
    const [path,state,project,url]=args,test=process.env.ATELIER_RELEASE_TEST==='true';
    if(test && project!=='atelier-release-test')throw new Error('Invalid test project');
    mkdirSync(state,{recursive:true,mode:0o700});
    if(existsSync(resolve(state,'current.json')))throw new Error('Baseline already exists');
    const manifest=validateManifest(json(path),undefined,test),config=resolve(state,'current.compose.json');
    snapshot(manifest,config,project,test,process.env.ATELIER_RELEASE_OBSERVABILITY==='true');await gate(config,project,manifest,url,test);
    if(!test)run(process.execPath,['scripts/audit-production-ports.mjs',project]);
    save(resolve(state,'current.json'),manifest);
    console.log('Initial digest release adopted after verification');
  }else if(command==='deploy')await deploy(args[0],resolve(args[1]),args[2],args[3],process.env.ATELIER_RELEASE_TEST==='true');
  else throw new Error('Usage: release.mjs names | manifest SHA REGISTRY/REPO OUTPUT | prepare MANIFEST CONFIG PROJECT | adopt/deploy MANIFEST STATE_DIR PROJECT HTTPS_URL');
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
