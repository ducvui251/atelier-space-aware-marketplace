import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { evaluate, collect, parseArgs, expectedImageFor } from './verify-service-live.mjs';

const C = 'ghcr.io/o/ai@sha256:aaa';
const OLD_COMMIT = 'oldcommit1';
const ok = (o = {}) => ({ running: true, restartCount: 0, health: 'healthy', image: C, revision: OLD_COMMIT, endpointOk: true, viaGatewayOk: true, detail: '', ...o });

test('healthy first round passes', () => {
  assert.equal(evaluate([ok()], C, false).state, 'pass');
});
test('starting then healthy: wait then pass', () => {
  const s = ok({ health: 'starting' });
  assert.equal(evaluate([s], C, false).state, 'wait');
  assert.equal(evaluate([s, ok()], C, false).state, 'pass');
});
test('same digest as the manifest passes even when the revision label is an older commit', () => {
  assert.equal(evaluate([ok({ revision: 'older-than-pushed-commit' })], C, false).state, 'pass');
});
test('different digest than the manifest never passes and names expected vs actual', () => {
  const other = ok({ image: 'ghcr.io/o/ai@sha256:bbb' });
  assert.equal(evaluate([other], C, false).state, 'wait');
  const r = evaluate([other, other], C, true);
  assert.equal(r.state, 'fail');
  assert.match(r.reason, /sha256:bbb/);
  assert.match(r.reason, /sha256:aaa/);
});
test('restart count growing by 2 fails before timeout', () => {
  const r = evaluate([ok({ restartCount: 0, health: 'starting' }), ok({ restartCount: 2, health: 'starting' })], C, false);
  assert.equal(r.state, 'fail');
  assert.match(r.reason, /restart loop/);
});
test('healthy but endpoint loading waits, then fails at timeout', () => {
  assert.equal(evaluate([ok({ endpointOk: false })], C, false).state, 'wait');
  const r = evaluate([ok({ endpointOk: false })], C, true);
  assert.equal(r.state, 'fail');
  assert.match(r.reason, /health|endpoint/i);
});
test('viaGatewayOk false blocks pass', () => {
  assert.equal(evaluate([ok({ viaGatewayOk: false })], C, false).state, 'wait');
  assert.equal(evaluate([ok({ viaGatewayOk: false })], C, true).state, 'fail');
});
test('not running blocks pass', () => {
  assert.equal(evaluate([ok({ running: false })], C, true).state, 'fail');
});

function fakeExec(inspectOverride = {}, failOn = []) {
  const calls = [];
  const fn = (cmd, args) => {
    calls.push([cmd, ...args]);
    const line = args.join(' ');
    if (failOn.some(f => line.includes(f))) throw new Error('boom');
    if (args[0] === 'ps' && line.includes('service=ai-classification-service')) return 'cid1\n';
    if (args[0] === 'ps' && line.includes('service=web-gateway')) return 'gw1\n';
    if (args[0] === 'inspect') return JSON.stringify([{ State: { Running: true, Health: { Status: 'healthy' } }, RestartCount: 1, Config: { Labels: { 'org.opencontainers.image.revision': OLD_COMMIT }, Env: [], Image: C }, ...inspectOverride }]);
    return '';
  };
  fn.calls = calls;
  return fn;
}

test('collect builds a sample from inspect and probes (read-only)', async () => {
  const exec = fakeExec();
  const s = await collect('ai-classification-service', 'proj', 'web-gateway', exec);
  assert.deepEqual({ ...s, detail: undefined }, { ...ok({ restartCount: 1 }), detail: undefined });
  const lab = n => ['ps', '-aq', '--filter', 'label=com.docker.compose.project=proj', '--filter', `label=com.docker.compose.service=${n}`];
  const args = exec.calls.map(c => c.slice(1));
  assert.deepEqual(args[0], lab('ai-classification-service'));
  assert.deepEqual(args[1], ['inspect', 'cid1']);
  assert.deepEqual(args[2].slice(0, 3), ['exec', 'cid1', 'sh']);
  assert.deepEqual(args[3], lab('web-gateway'));
  assert.deepEqual(args[4].slice(0, 4), ['exec', 'gw1', 'node', '-e']);
  assert.match(args[4][4], /http:\/\/ai-classification-service:4109\/health/);
  for (const c of args) assert.ok(['ps', 'inspect', 'exec', 'logs'].includes(c[0]), c.join(' '));
  assert.ok(!args.some(c => c.includes('compose')));
});
test('collect reports failed probes as false, never throws', async () => {
  const s = await collect('ai-classification-service', 'proj', 'web-gateway', fakeExec({}, ['curl', 'fetch(']));
  assert.equal(s.endpointOk, false);
  assert.equal(s.viaGatewayOk, false);
});
test('collect tolerates a missing container', async () => {
  const exec = () => '';
  const s = await collect('x-service', 'proj', 'web-gateway', exec);
  assert.equal(s.running, false);
});

test('parseArgs accepts valid input and defaults', () => {
  const r = parseArgs(['svc', 'abc', '--project', 'p', '--manifest', 'm.json', '--timeout', '30', '--interval', '2']);
  assert.deepEqual(r, { service: 'svc', commit: 'abc', project: 'p', manifest: 'm.json', gateway: 'web-gateway', timeout: 30, interval: 2 });
  assert.equal(parseArgs(['svc', 'abc', '--project', 'p', '--manifest', 'm.json']).timeout, 900);
});
test('parseArgs rejects NaN, negative and zero timeout/interval', () => {
  for (const bad of ['abc', '-5', '0']) {
    assert.throws(() => parseArgs(['s', 'c', '--project', 'p', '--manifest', 'm.json', '--timeout', bad]), /--timeout/);
    assert.throws(() => parseArgs(['s', 'c', '--project', 'p', '--manifest', 'm.json', '--interval', bad]), /--interval/);
  }
});
test('collect caps each docker call timeout by the remaining deadline', async () => {
  const seen = [];
  const exec = (cmd, args, o) => { seen.push(o.timeout); return ''; };
  await collect('x', 'p', 'g', exec, Date.now() + 5000);
  assert.ok(seen.every(t => t <= 5000 && t >= 1000), String(seen));
});

test('parseArgs rejects a missing --manifest', () => {
  assert.throws(() => parseArgs(['svc', 'abc', '--project', 'p']), /Usage/);
});
test('expectedImageFor reads the recorded image and fails clearly without the service', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vsl-'));
  const file = join(dir, 'current.json');
  writeFileSync(file, JSON.stringify({ images: { 'ai-classification-service': C } }));
  assert.equal(expectedImageFor(file, 'ai-classification-service'), C);
  assert.throws(() => expectedImageFor(file, 'web-gateway'), /no image recorded for service web-gateway/);
  assert.throws(() => expectedImageFor(join(dir, 'missing.json'), 'x'), /Cannot read manifest/);
});
