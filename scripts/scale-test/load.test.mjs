import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('finite load requests GET only, records upstreams and rejects corrupted catalog data', async () => {
  let corrupt = false;
  const server = createServer((request, response) => {
    assert.equal(request.method, 'GET');
    assert.equal(request.headers['x-service-token'], 'atelier-scale-test-only-token');
    response.setHeader('content-type', 'application/json');
    response.setHeader('x-scale-upstream', 'replica-test');
    response.end(JSON.stringify({ total: 1, items: [{ id: 'fixture-id', price: corrupt && request.url === '/catalog' ? 99 : 1 }] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const directory = await mkdtemp(path.join(tmpdir(), 'atelier-load-test-'));
  try {
    for (const expectedCode of [0, 1]) {
      const base = `http://127.0.0.1:${server.address().port}`;
      const output = path.join(directory, `${expectedCode}.json`);
      const child = spawn(process.execPath, [fileURLToPath(new URL('./load.mjs', import.meta.url))], {
        env: { ...process.env, TARGET_URL: `${base}/catalog`, FIXTURE_URL: `${base}/fixture`, CONCURRENCY: '1', WARMUP_SECONDS: '0', MEASURE_SECONDS: '0.15', OUTPUT_FILE: output }, stdio: 'ignore',
      });
      const code = await new Promise((resolve, reject) => { child.on('close', resolve); child.on('error', reject); });
      assert.equal(code, expectedCode);
      const report = JSON.parse(await readFile(output, 'utf8'));
      assert.ok(report.requests > 0);
      assert.ok(report.upstreams['replica-test'] > 0);
      assert.equal(report.errors.content, corrupt ? report.requests : 0);
      corrupt = true;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true });
  }
});
