import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXTERNAL_SERVICES, LEGACY_OPTIONAL_SERVICES,serviceNames, affectedServices, mergeManifest, validateManifest, requiredDependencies, httpPort, probeArgs, validateGatewayImage, configurationHash, imageInspectPlatform, imageMatchesContainer, requireServices } from './release.mjs';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const graph = [
  { dir:'packages/contracts', name:'contracts', dependencies:[] },
  { dir:'packages/config', name:'config', dependencies:['contracts'] },
  { dir:'services/commerce-service', name:'commerce-service', dependencies:['config'] },
  { dir:'apps/web-gateway', name:'web-gateway', dependencies:['commerce-service'] },
  { dir:'services/account-service', name:'account-service', dependencies:[] },
];

test('configuration hashes agree across Linux and Windows checkout line endings',()=>{
  assert.equal(configurationHash(['services:\n  gateway:\n','export TOKEN\n']),configurationHash(['services:\r\n  gateway:\r\n','export TOKEN\r\n']));
  assert.notEqual(configurationHash(['port: 3000\n']),configurationHash(['port: 3001\n']));
});
const images = Object.fromEntries(['commerce-service','account-service','web-gateway'].map(s=>[s,`ghcr.io/test/atelier/${s}@sha256:${'a'.repeat(64)}`]));
const old = { version:1, commit:'a'.repeat(40), configVersion:'b'.repeat(64), gatewayBuildConfigVersion:'e'.repeat(64), images };
test('image identity handles classic and containerd stores without accepting moved tags or indexes',()=>{
  const digest='sha256:'+ 'a'.repeat(64), wrong='sha256:'+ 'b'.repeat(64);
  assert.deepEqual(imageInspectPlatform({Image:digest}),[]);
  assert.equal(imageMatchesContainer({Image:digest},{Id:digest}),true);
  assert.equal(imageMatchesContainer({Image:digest},{Id:wrong}),false);
  const actual={Image:digest,ImageManifestDescriptor:{digest,platform:{os:'linux',architecture:'arm64',variant:'v8'}}};
  assert.deepEqual(imageInspectPlatform(actual),['--platform','linux/arm64/v8']);
  const descriptor={digest,mediaType:'application/vnd.oci.image.manifest.v1+json'};
  assert.equal(imageMatchesContainer(actual,{Id:wrong,Descriptor:descriptor}),true);
  assert.equal(imageMatchesContainer(actual,{Id:digest,Descriptor:{...descriptor,digest:wrong}}),false);
  assert.equal(imageMatchesContainer(actual,{Id:digest}),false);
  assert.equal(imageMatchesContainer(actual,{Id:digest,Descriptor:{...descriptor,mediaType:'application/vnd.oci.image.index.v1+json'}}),false);
  assert.throws(()=>imageInspectPlatform({...actual,ImageManifestDescriptor:{digest}}));
});
test('workspace changes include transitive consumers, deleted paths and shared build/config changes',()=>{
  assert.deepEqual(affectedServices(['services/commerce-service/src/deleted.ts'],graph),['commerce-service','web-gateway']);
  assert.deepEqual(affectedServices(['packages/contracts/src/index.ts'],graph),['commerce-service','web-gateway']);
  assert.deepEqual(affectedServices(['infra/Dockerfile.service'],graph),['account-service','commerce-service','web-gateway']);
  assert.deepEqual(affectedServices(['docker-compose.production.yml'],graph),['account-service','ai-classification-service','commerce-service','web-gateway']);
  assert.deepEqual(affectedServices(['runbooks/local-dev.md'],graph),[]);
});
test('ai-classification-service is an external release service that Node-only changes do not touch',()=>{
  const ai='ai-classification-service';
  assert.deepEqual(EXTERNAL_SERVICES[ai],{dir:'services/ai-classification-service',paths:['infra/Dockerfile.ai-service'],port:4109,probes:['/health']});
  assert.ok(serviceNames(graph).includes(ai));
  assert.deepEqual(affectedServices(['services/ai-classification-service/src/app.py'],graph),[ai]);
  assert.deepEqual(affectedServices(['infra/Dockerfile.ai-service'],graph),[ai]);
  assert.deepEqual(affectedServices(['infra/Dockerfile.gateway'],graph),['account-service','commerce-service','web-gateway']);
  assert.deepEqual(affectedServices(['infra/Dockerfile.gateway','services/ai-classification-service/src/app.py'],graph),[ai,'account-service','commerce-service','web-gateway'].sort());
  assert.deepEqual(affectedServices(['infra/Dockerfile.ai-service','infra/Dockerfile.gateway'],graph),[ai,'account-service','commerce-service','web-gateway'].sort());
  assert.ok(affectedServices(['infra/Dockerfile.gateway'],graph).includes('web-gateway'));
  assert.ok(affectedServices(['docker-compose.yml'],graph).includes(ai));
  assert.ok(!affectedServices(['services/commerce-service/x.ts'],graph).includes(ai));
  const cwd=process.cwd(), dir=mkdtempSync(join(tmpdir(),'release-ext-'));
  try {process.chdir(dir);assert.ok(!serviceNames(graph).includes(ai));assert.ok(!affectedServices(['services/ai-classification-service/x.py'],graph).includes(ai));} finally {process.chdir(cwd);rmSync(dir,{recursive:true,force:true});}
});
test('manifest retains unaffected digests and rejects mutable refs, invalid revisions or missing images',()=>{
  const next={...old,commit:'c'.repeat(40),images:{...images,'commerce-service':images['commerce-service'].replace(/a{64}/,'d'.repeat(64))}};
  assert.equal(mergeManifest(old,next,['commerce-service']).images['account-service'],old.images['account-service']);
  assert.throws(()=>validateManifest({...old,commit:'HEAD'},Object.keys(images)));
  assert.throws(()=>validateManifest({...old,images:{...images,'web-gateway':'ghcr.io/test/atelier/web-gateway:latest'}},Object.keys(images)));
  assert.throws(()=>validateManifest({...old,images:{}},Object.keys(images)));
  assert.deepEqual(mergeManifest(old,next,[]).images,old.images);
});
test('the compatibility check reads the previous manifest with LEGACY_OPTIONAL_SERVICES',()=>{
  const source=readFileSync('scripts/test-release-compatibility.mjs','utf8');
  assert.match(source,/validateManifest\(JSON\.parse\(readFileSync\(path,'utf8'\)\),undefined,false,LEGACY_OPTIONAL_SERVICES\)/);
  assert.match(source,/import \{[^}]*LEGACY_OPTIONAL_SERVICES[^}]*\} from '\.\/release\.mjs'/);
});
test('a baseline manifest lacking only ai-classification-service is accepted and merged, a new manifest is not',()=>{
  const ai='ai-classification-service', names=[...Object.keys(images),ai], digest=`ghcr.io/test/atelier/${ai}@sha256:${'e'.repeat(64)}`;
  const oldNoAi={...old,images}, next={...old,commit:'c'.repeat(40),images:{...images,[ai]:digest}};
  assert.deepEqual(LEGACY_OPTIONAL_SERVICES,[ai]);
  assert.doesNotThrow(()=>validateManifest(oldNoAi,names,false,[ai]));
  assert.throws(()=>validateManifest(oldNoAi,names,false));
  const {'account-service':_,...noAccount}=images;
  assert.throws(()=>validateManifest({...old,images:noAccount},names,false,[ai]));
  assert.throws(()=>validateManifest({...old,images:{...noAccount,[ai]:digest}},names,false,[ai]));
  assert.doesNotThrow(()=>validateManifest(next,names,false,[ai]));
  assert.doesNotThrow(()=>validateManifest(next,names,false));
  const merged=mergeManifest(oldNoAi,next,[]);
  assert.equal(merged.images[ai],digest);
  for(const s of Object.keys(images))assert.equal(merged.images[s],oldNoAi.images[s]);
  const source=readFileSync('scripts/release.mjs','utf8');
  assert.ok(source.includes('validateManifest(json(current),undefined,test,LEGACY_OPTIONAL_SERVICES)'));
  assert.ok(!source.split('\n').filter(l=>l.includes('validateManifest(json(manifestPath)')).some(l=>l.includes('LEGACY_OPTIONAL_SERVICES')));
});
test('CI tests built images before publishing and deploy never builds images',()=>{
  const workflow=readFileSync('.github/workflows/ci.yml','utf8');
  assert.ok(workflow.indexOf('Test release images') < workflow.indexOf('Publish tested images'));
  assert.ok(workflow.includes('scripts/release.mjs deploy'));
  assert.ok(!workflow.slice(workflow.indexOf('  deploy-vps:')).includes('docker compose build'));
});
test('Docker context excludes nested local environment files and imported images',()=>{
  const ignore=readFileSync('.dockerignore','utf8');
  assert.ok(ignore.includes('**/.env.*'));
  assert.ok(ignore.split(/\r?\n/).includes('apps/web-gateway/public/img/met-import/'));
});
test('independent deployment checks transitive database/broker dependencies too',()=>{
  const config={services:{gateway:{depends_on:{commerce:{}}},commerce:{depends_on:{artist:{},broker:{}}},artist:{depends_on:{postgres:{}}},broker:{},postgres:{}}};
  assert.deepEqual(requiredDependencies(config,['gateway']),['artist','broker','commerce','postgres']);
});
test('readiness uses the application port even with a telemetry exporter port',()=>{
  assert.equal(httpPort('recommendation-service',{OTEL_METRICS_PORT:'9464',RECOMMENDATION_PORT:'4105'}),4105);
  assert.equal(httpPort('web-gateway',{}),3000);
  assert.throws(()=>httpPort('commerce-service',{OTEL_METRICS_PORT:'9464'}));
});
test('an unaffected Gateway retains its matching build configuration hash',()=>{
  const next={...old,gatewayBuildConfigVersion:'f'.repeat(64)};
  assert.equal(mergeManifest(old,next,[]).gatewayBuildConfigVersion,old.gatewayBuildConfigVersion);
  assert.equal(mergeManifest(old,next,['web-gateway']).gatewayBuildConfigVersion,next.gatewayBuildConfigVersion);
});
test('release builds identify their source repository and exact commit',()=>{
  for(const file of ['infra/Dockerfile.service','infra/Dockerfile.gateway','infra/Dockerfile.ai-service']){
    const source=readFileSync(file,'utf8');
    assert.ok(source.includes('org.opencontainers.image.revision=${RELEASE_COMMIT}'));
    assert.ok(source.includes('org.opencontainers.image.source=${RELEASE_SOURCE}'));
  }
});
test('production refuses a Gateway built without its authentication configuration',()=>{
  assert.throws(()=>validateGatewayImage({Config:{Env:[]}}));
  assert.throws(()=>validateGatewayImage({Config:{Env:['NEXT_PUBLIC_SUPABASE_URL=https://fixture.supabase.co']}}));
  assert.doesNotThrow(()=>validateGatewayImage({Config:{Env:['NEXT_PUBLIC_SUPABASE_URL=https://fixture.supabase.co','NEXT_PUBLIC_SUPABASE_ANON_KEY=public-fixture-key']}}));
});

test('probeArgs: the AI service is probed with curl and must report status ok, Node services keep the node probe',()=>{
  assert.equal(httpPort('ai-classification-service',{}),4109);
  assert.throws(()=>httpPort('commerce-service',{}));
  const ai=probeArgs('ai-classification-service',4109,'/health');
  assert.deepEqual(ai.slice(0,2),['sh','-c']);
  for(const part of ['curl -fsS','127.0.0.1:4109/health','"ok"'])assert.ok(ai[2].includes(part),part);
  assert.ok(!ai[2].includes('node'));
  const node=probeArgs('commerce-service',4104,'/ready');
  assert.deepEqual(node.slice(0,2),['node','-e']);
  assert.ok(node[2].includes('x-service-token'));
});

test('deploy-vps verifies the AI service after the deploy step, before the demo job, with room in the timeout', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const deployAt = workflow.indexOf('- name: Deploy tested digests with verified rollback');
  const verifyAt = workflow.indexOf('- name: Verify AI service until it runs normally');
  const demoAt = workflow.indexOf('\n  deploy:');
  assert.ok(deployAt > 0 && verifyAt > deployAt && demoAt > verifyAt);
  const step = workflow.slice(verifyAt, demoAt);
  assert.ok(step.includes('scripts/verify-service-live.mjs ai-classification-service "$GITHUB_SHA"'));
  assert.ok(step.includes('--manifest .runtime-logs/releases/current.json'));
  assert.match(step, /VPS_COMPOSE_PROJECT: \$\{\{ vars\.VPS_COMPOSE_PROJECT \}\}/);
  assert.ok(step.includes(': "${VPS_COMPOSE_PROJECT:?Set VPS_COMPOSE_PROJECT}"'));
  assert.ok(!step.includes('if: always()'));
  const job = workflow.slice(workflow.indexOf('\n  deploy-vps:'), demoAt);
  assert.ok(job.includes('timeout-minutes: 45'));
});

test('requireServices names every service a baseline compose config lacks', () => {
  assert.doesNotThrow(() => requireServices({ services: { a: {}, b: {} } }, ['a', 'b'], 'Baseline compose config'));
  assert.throws(() => requireServices({ services: { a: {} } }, ['a', 'b', 'c'], 'Baseline compose config'), /Baseline compose config lacks service: b, c/);
  assert.throws(() => requireServices({}, ['a'], 'Baseline compose config'), /lacks service: a/);
});
