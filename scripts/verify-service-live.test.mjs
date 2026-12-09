import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, collect } from './verify-service-live.mjs';

const C = 'abc123';
const ok = (o = {}) => ({ running: true, restartCount: 0, health: 'healthy', revision: C, endpointOk: true, viaGatewayOk: true, detail: '', ...o });

test('healthy first round passes', () => {
  assert.equal(evaluate([ok()], C, false).state, 'pass');
});
test('starting then healthy: wait then pass', () => {
  const s = ok({ health: 'starting' });
  assert.equal(evaluate([s], C, false).state, 'wait');
  assert.equal(evaluate([s, ok()], C, false).state, 'pass');
});
test('wrong revision for whole window fails naming the revision', () => {
  const r = evaluate([ok({ revision: 'old' })], C, true);
  assert.equal(r.state, 'fail');
  assert.match(r.reason, /revision/);
  assert.equal(evaluate([ok({ revision: 'old' })], C, false).state, 'wait');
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
    if (line.includes('ps -q ai-classification-service')) return 'cid1\n';
    if (line.includes('ps -q web-gateway')) return 'gw1\n';
    if (args[0] === 'inspect') return JSON.stringify([{ State: { Running: true, Health: { Status: 'healthy' } }, RestartCount: 1, Config: { Labels: { 'org.opencontainers.image.revision': C }, Env: [] }, ...inspectOverride }]);
    return '';
  };
  fn.calls = calls;
  return fn;
}

test('collect builds a sample from inspect and probes (read-only)', async () => {
  const exec = fakeExec();
  const s = await collect('ai-classification-service', 'proj', 'web-gateway', exec);
  assert.deepEqual({ ...s, detail: undefined }, { ...ok({ restartCount: 1 }), detail: undefined });
  for (const c of exec.calls) assert.ok(!/\b(restart|stop|start|up|down|rm|kill)\b/.test(c.slice(0, 5).join(' ')), c.join(' '));
  assert.ok(exec.calls.some(c => c.includes('exec') && c.join(' ').includes('http://ai-classification-service:4109/health')));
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
