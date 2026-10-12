import test from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, summarize, summarizeResources, summarizePools } from './report.mjs';

test('fingerprint preserves record values but ignores item and property order', () => {
  const first = [{ id: 'b', nested: { y: 2, x: 1 } }, { id: 'a', price: 4 }];
  assert.equal(fingerprint(first), fingerprint([{ price: 4, id: 'a' }, { nested: { x: 1, y: 2 }, id: 'b' }]));
  assert.notEqual(fingerprint(first), fingerprint([{ id: 'b', nested: { y: 3, x: 1 } }, { id: 'a', price: 4 }]));
});
test('resource summary keeps CPU averages and memory peaks per container', () => {
  const summary = summarizeResources([{ stats: [{ Name: 'catalog-1', CPUPerc: '20.0%', MemPerc: '10%', MemUsage: '25MiB / 256MiB' }] },
    { stats: [{ Name: 'catalog-1', CPUPerc: '40.0%', MemPerc: '20%', MemUsage: '50MiB / 256MiB' }] }]);
  assert.deepEqual(summary['catalog-1'], { samples: 2, averageCpuPercent: 30, peakCpuPercent: 40, peakMemoryPercent: 20, peakMemoryUsage: '50MiB / 256MiB' });
  assert.throws(() => summarizeResources([{ stats: [{ Name: 'bad', CPUPerc: '--', MemPerc: '1%' }] }]));
});
test('pool report parses labelled connections independently per replica and state', () => {
  const report = summarizePools([{ snapshots: [{ address: 'a', lines: ['atelier_db_pool_connections{state="waiting",service="catalog"} 2', 'atelier_db_pool_connections{state="total"} 5'] }, { address: 'b', lines: ['atelier_db_pool_connections{state="waiting"} 0'] }] }]);
  assert.deepEqual(report.a.waiting, { samples: 1, average: 2, peak: 2 });
  assert.equal(report.b.waiting.peak, 0);
  assert.throws(() => summarizePools([]), /No parseable/);
});
test('report distinguishes HTTP, transport and content errors, successes and upstream evidence', () => {
  const samples = Array.from({ length: 20 }, (_, i) => ({ durationMs: i + 1, upstream: i % 2 ? 'a' : 'b', error: i < 3 ? ['http', 'transport', 'content'][i] : null }));
  assert.deepEqual(summarize(samples, 2000), { requests: 20, successes: 17, throughput: 8.5, p95Ms: 19,
    errors: { http: 1, transport: 1, content: 1 }, upstreams: { b: 10, a: 10 } });
  assert.equal(summarize([], 1000).p95Ms, null);
});
