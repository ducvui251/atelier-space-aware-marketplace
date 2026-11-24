import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GALLERY_ARTWORK_SLOTS } from '../../packages/contracts/src/gallery-artwork-slots.ts';
import { applyFix } from './apply-fix.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const sources = ['gallery-artwork-slots.ts', 'new-gallery-artwork-slots.ts'].map(name => path.join(root, 'packages/contracts/src', name));
const baselinePath = path.join(here, 'baseline-slots.json');

function run(fixes) {
  const dir = mkdtempSync(path.join(tmpdir(), 'slot-fixes-'));
  const targets = sources.map(source => { const target = path.join(dir, path.basename(source)); copyFileSync(source, target); return target; });
  const fixesPath = path.join(dir, 'slot-fixes.json');
  writeFileSync(fixesPath, JSON.stringify(fixes));
  const result = spawnSync(process.execPath, [path.join(here, 'apply-fixes.mjs'), '--fixes', fixesPath, '--baseline', baselinePath, ...targets.flatMap(target => ['--target', target])], { encoding: 'utf8' });
  return { result, before: sources.map(source => readFileSync(source)), after: targets.map(target => readFileSync(target)) };
}

test('baseline-slots.json snapshots all eleven galleries with their slot counts', () => {
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  assert.equal(Object.keys(baseline).length, 11);
  assert.deepEqual(Object.keys(baseline).sort(), Object.keys(GALLERY_ARTWORK_SLOTS).sort());
  for (const [gallery, slots] of Object.entries(GALLERY_ARTWORK_SLOTS)) assert.equal(baseline[gallery].length, slots.length, gallery);
});

test('committed slot-fixes.json is an object of galleries', () => {
  const fixes = JSON.parse(readFileSync(path.join(here, 'slot-fixes.json'), 'utf8'));
  assert.equal(typeof fixes, 'object');
  assert.ok(fixes && !Array.isArray(fixes));
});

test('no fixes leaves both slot files byte-identical', () => {
  const { result, before, after } = run({});
  assert.equal(result.status, 0, result.stderr);
  before.forEach((bytes, i) => assert.ok(bytes.equals(after[i])));
});

test('one fix rewrites exactly its own line and keeps the line ending', () => {
  const fix = { offset: [0.1, -0.05], depth: 0.02, width: 1.1, rotationDelta: [1, 2, 3] };
  const { result, before, after } = run({ 'the-morning-room': { 4: fix } });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(before[0].equals(after[0]));
  const oldLines = before[1].toString('utf8').split('\n'), newLines = after[1].toString('utf8').split('\n');
  assert.equal(newLines.length, oldLines.length);
  const changed = oldLines.flatMap((line, i) => line === newLines[i] ? [] : [i]);
  assert.equal(changed.length, 1);
  const [index] = changed;
  assert.equal(newLines[index].endsWith('\r'), oldLines[index].endsWith('\r'));
  const written = JSON.parse(newLines[index].trim().replace(/,$/, ''));
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))['the-morning-room'][4];
  assert.deepEqual(JSON.parse(oldLines[index].trim().replace(/,$/, '')), baseline);
  const expected = applyFix(baseline, fix);
  assert.deepEqual(Object.keys(written), Object.keys(expected));
  assert.deepEqual(written.outline, baseline.outline);
  const flat = value => Array.isArray(value) ? value.flatMap(flat) : typeof value === 'object' ? Object.values(value).flatMap(flat) : [value];
  flat(written).forEach((value, i) => { assert.ok(Math.abs(value - flat(expected)[i]) <= 5e-7); assert.equal(Number(value.toFixed(6)), value); });
});

test('a fix in the hand-measured file is applied there', () => {
  const { result, before, after } = run({ 'the-picture-gallery': { 0: { offset: [0.01, 0] } } });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(before[1].equals(after[1]));
  assert.ok(!before[0].equals(after[0]));
  assert.equal(after[0].toString().split('\n').length, before[0].toString().split('\n').length);
});

test('an unknown index, an unknown gallery or a fix past the limits exits 1 without writing', () => {
  for (const fixes of [{ 'the-morning-room': { 999: { offset: [0.1, 0] } } }, { 'nope': { 0: { offset: [0.1, 0] } } }, { 'the-morning-room': { 0: { depth: 0.2 } } }, { 'the-morning-room': { 0: { offset: [0.1, 0] }, '01': { offset: [0.1, 0] } } }]) {
    const { result, before, after } = run(fixes);
    assert.equal(result.status, 1, JSON.stringify(fixes));
    assert.match(result.stderr, /\S/);
    before.forEach((bytes, i) => assert.ok(bytes.equals(after[i])));
  }
});
