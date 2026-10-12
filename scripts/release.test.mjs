import assert from 'node:assert/strict';
import { test } from 'node:test';
import { affectedServices, mergeManifest, validateManifest, requiredDependencies, httpPort, validateGatewayImage, configurationHash, imageInspectPlatform, imageMatchesContainer } from './release.mjs';
import { readFileSync } from 'node:fs';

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
  assert.deepEqual(affectedServices(['docker-compose.production.yml'],graph),['account-service','commerce-service','web-gateway']);
  assert.deepEqual(affectedServices(['runbooks/local-dev.md'],graph),[]);
});
test('manifest retains unaffected digests and rejects mutable refs, invalid revisions or missing images',()=>{
  const next={...old,commit:'c'.repeat(40),images:{...images,'commerce-service':images['commerce-service'].replace(/a{64}/,'d'.repeat(64))}};
  assert.equal(mergeManifest(old,next,['commerce-service']).images['account-service'],old.images['account-service']);
  assert.throws(()=>validateManifest({...old,commit:'HEAD'},Object.keys(images)));
  assert.throws(()=>validateManifest({...old,images:{...images,'web-gateway':'ghcr.io/test/atelier/web-gateway:latest'}},Object.keys(images)));
  assert.throws(()=>validateManifest({...old,images:{}},Object.keys(images)));
  assert.deepEqual(mergeManifest(old,next,[]).images,old.images);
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
  for(const file of ['infra/Dockerfile.service','infra/Dockerfile.gateway']){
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
