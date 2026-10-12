import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { fingerprint, summarize } from './report.mjs';

const concurrency = Number(process.env.CONCURRENCY ?? 1);
const warmupMs = Number(process.env.WARMUP_SECONDS ?? 30) * 1000;
const measuredMs = Number(process.env.MEASURE_SECONDS ?? 120) * 1000;
if (![1, 10, 25].includes(concurrency) || !Number.isFinite(warmupMs) || warmupMs < 0 || !Number.isFinite(measuredMs) || measuredMs <= 0) throw new Error('Invalid finite load configuration');
const url = process.env.TARGET_URL ?? 'http://catalog-proxy:8080/v1/catalog/artworks';
const fixtureUrl = process.env.FIXTURE_URL ?? 'http://source-fixture:4103/v1/artist-artwork/artworks';
const headers = { 'x-service-token': process.env.ATELIER_INTERNAL_SERVICE_TOKEN ?? 'atelier-scale-test-only-token' };
for (const endpoint of [url, fixtureUrl]) if (new URL(endpoint).protocol !== 'http:') throw new Error('Isolated HTTP endpoints required');
const fixtureResponse = await fetch(fixtureUrl, { headers, signal: AbortSignal.timeout(10000) });
if (!fixtureResponse.ok) throw new Error(`Fixture HTTP ${fixtureResponse.status}`);
const fixture = await fixtureResponse.json();
if (!Array.isArray(fixture.items) || !fixture.items.length) throw new Error('Empty fixture');
const expectedFingerprint = fingerprint(fixture.items);
const startedAt = new Date().toISOString();
const start = performance.now();
const measuredStart = start + warmupMs;
const deadline = measuredStart + measuredMs;
const samples = [];
const timeline = {};
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (performance.now() < deadline) {
    const requestStart = performance.now();
    const sample = { durationMs: 0, upstream: null, error: null };
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
      sample.upstream = response.headers.get('x-scale-upstream');
      if (!response.ok) { await response.arrayBuffer(); sample.error = 'http'; }
      else {
        try {
          const body = await response.json();
          if (body.total !== fixture.items.length || !Array.isArray(body.items) || body.items.length !== fixture.items.length || fingerprint(body.items) !== expectedFingerprint) sample.error = 'content';
        } catch { sample.error = 'content'; }
      }
    } catch { sample.error = 'transport'; }
    const completed = performance.now();
    sample.durationMs = completed - requestStart;
    if (requestStart >= measuredStart && requestStart < deadline) {
      samples.push(sample);
      const second = Math.floor((requestStart - measuredStart) / 1000);
      timeline[second] ??= { successes: 0, errors: 0, upstreams: {} };
      timeline[second][sample.error ? 'errors' : 'successes']++;
      if (sample.upstream) timeline[second].upstreams[sample.upstream] = (timeline[second].upstreams[sample.upstream] ?? 0) + 1;
    }
  }
}));
const report = { startedAt, concurrency, warmupMs, measuredMs, fixtureCount: fixture.items.length, expectedFingerprint,
  ...summarize(samples, measuredMs), timeline };
const output = process.env.OUTPUT_FILE ?? '/results/load.json';
await writeFile(output, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
if (!report.successes || Object.values(report.errors).some(Boolean)) process.exitCode = 1;
