import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

test('release CLI fetches missing infrastructure without pulling or rebuilding application images', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atelier-release-cli-'));
  try {
    mkdirSync(join(dir, 'scripts'));
    for (const file of ['release-images.mjs', 'release.mjs']) copyFileSync(resolve('scripts', file), join(dir, 'scripts', file));
    for (const root of ['packages', 'services', 'apps']) mkdirSync(join(dir, root));
    mkdirSync(join(dir, 'apps/web-gateway'));
    writeFileSync(join(dir, 'apps/web-gateway/package.json'), JSON.stringify({ name: '@atelier/web-gateway' }));
    const loader = join(dir, 'docker-fixture.mjs');
    writeFileSync(loader, `
      import assert from 'node:assert/strict';
      import childProcess from 'node:child_process';
      import { syncBuiltinESMExports } from 'node:module';
      const cached = new Set(['web-gateway']);
      let started = false;
      childProcess.execFileSync = (exe, args) => {
        if (exe !== 'docker') { assert.ok(started); return; }
        const command = args[args.indexOf('.runtime-logs/release-images.json') + 1];
        if (command === 'pull') {
          assert.deepEqual(args.slice(-2), ['postgres', 'message-broker']);
          cached.add('postgres'); cached.add('message-broker');
        } else if (command === 'up') {
          assert.ok(cached.has('postgres'), 'No such image: postgres:16-alpine');
          assert.ok(cached.has('message-broker'), 'RabbitMQ image missing');
          assert.ok(args.includes('--no-build'));
          assert.equal(args[args.indexOf('--pull') + 1], 'never');
          started = true;
        } else { assert.equal(command, 'exec'); assert.ok(started); }
      };
      syncBuiltinESMExports();
      process.on('exit', () => assert.ok(started, 'Release never started'));
    `);
    execFileSync(process.execPath, ['--import', pathToFileURL(loader).href, 'scripts/release-images.mjs', 'test', 'ghcr.io/test/atelier', 'a'.repeat(40)], { cwd: dir, stdio: 'pipe' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
