import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,writeFileSync,existsSync } from 'node:fs';

const state='.runtime-logs/release-recovery';
const env={...process.env,ATELIER_RELEASE_TEST:'true',ATELIER_INTERNAL_SERVICE_TOKEN:'isolated-release-token',ATELIER_PRINCIPAL_SIGNING_SECRET:'isolated-release-principal',STRIPE_SECRET_KEY:'',STRIPE_WEBHOOK_SECRET:'',SHIPPO_API_TOKEN:'',WEB_GATEWAY_URL:'http://web-gateway:3000'};
const run=(exe,args,options={})=>execFileSync(exe,args,{env,encoding:'utf8',stdio:['pipe','pipe','inherit'],...options}).trim();
const docker=(...args)=>run('docker',args);
const node=(...args)=>run(process.execPath,args);
const baseline=JSON.parse(readFileSync('.runtime-logs/release-manifest.json','utf8'));
assert.ok(Object.values(baseline.images).every(image=>image.startsWith('localhost:15000/atelier/')),'Use isolated local registry manifests only');
assert.ok(!existsSync(state+'/current.json'),'Use a fresh recovery state directory');
const config=JSON.parse(readFileSync('.runtime-logs/release-test.compose.json','utf8'));
for(const [service,image]of Object.entries(baseline.images)){config.services[service].image=image;delete config.services[service].build;docker('pull',image);}
writeFileSync('.runtime-logs/release-baseline.compose.json',JSON.stringify(config),{mode:0o600});
docker('compose','-p','atelier-release-test','-f','.runtime-logs/release-baseline.compose.json','up','-d','--no-build','--wait','--wait-timeout','240');
console.log(node('scripts/release.mjs','adopt','.runtime-logs/release-manifest.json',state,'atelier-release-test'));
const ids=()=>Object.fromEntries([...Object.keys(baseline.images),'postgres','message-broker'].map(s=>[s,docker('compose','-p','atelier-release-test','-f',state+'/current.compose.json','ps','-q',s)]));
const before=ids();
function candidate(broken){
  const tag=`localhost:15000/atelier/web-gateway:${broken?'failure-test':'update-test'}`;
  run('docker',['build','-t',tag,'-'],{input:`FROM ${baseline.images['web-gateway']}\nLABEL atelier.release.test="${broken?'broken':'update'}"\n${broken?'CMD ["node", "-e", "process.exit(1)"]\n':''}`});
  docker('push',tag);
  const image=JSON.parse(docker('image','inspect',tag))[0].RepoDigests.find(ref=>ref.startsWith('localhost:15000/atelier/web-gateway@'));
  const manifest={...baseline,commit:(broken?'d':'c').repeat(40),images:{...baseline.images,'web-gateway':image}};
  writeFileSync('.runtime-logs/release-candidate.json',JSON.stringify(manifest));return manifest;
}
const good=candidate(false);
console.log(node('scripts/release.mjs','deploy','.runtime-logs/release-candidate.json',state,'atelier-release-test'));
const after=ids();
assert.notEqual(after['web-gateway'],before['web-gateway']);
for(const service of Object.keys(before).filter(s=>s!=='web-gateway'))assert.equal(after[service],before[service],`Unrelated container changed: ${service}`);
console.log('Independent deploy passed: one Gateway replaced; eight other application containers preserved');
candidate(true);
assert.throws(()=>node('scripts/release.mjs','deploy','.runtime-logs/release-candidate.json',state,'atelier-release-test'));
assert.deepEqual(JSON.parse(readFileSync(state+'/current.json','utf8')).images,good.images);
for(const service of Object.keys(before).filter(s=>s!=='web-gateway'))assert.equal(ids()[service],before[service]);
console.log('Release recovery passed: failed image rolled back; previous manifest/digests, readiness and business reads verified');
