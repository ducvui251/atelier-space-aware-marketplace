import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEPTH_FLOOR, mergeFindings } from './merge-findings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const a = { offset: [0.1, 0] }, b = { width: 0.9 };

test('a misfit with a correction becomes a fix, ok and unsure do not', () => {
  const { fixes, summary } = mergeFindings([{ gallery: 'g', round: 1, findings: [
    { slot: 0, verdict: 'ok', problem: '' },
    { slot: 1, verdict: 'misfit', problem: 'low', correction: a },
    { slot: 2, verdict: 'unsure', problem: 'hidden' },
  ] }]);
  assert.deepEqual(fixes, { g: { 1: a } });
  assert.deepEqual(summary, { g: { ok: [0], fixed: [1], unsure: [2] } });
});

test('a misfit without a correction counts as unsure', () => {
  const { fixes, summary } = mergeFindings([{ gallery: 'g', round: 1, findings: [{ slot: 3, verdict: 'misfit', problem: 'odd' }, { slot: 4, verdict: 'misfit', problem: 'odd', correction: {} }] }]);
  assert.deepEqual(fixes, {});
  assert.deepEqual(summary, { g: { ok: [], fixed: [], unsure: [3, 4] } });
});

test('the highest round wins whatever the file order', () => {
  const { fixes, summary } = mergeFindings([
    { gallery: 'g', round: 2, findings: [{ slot: 1, verdict: 'misfit', problem: 'still low', correction: b }] },
    { gallery: 'g', round: 1, findings: [{ slot: 1, verdict: 'misfit', problem: 'low', correction: a }] },
  ]);
  assert.deepEqual(fixes, { g: { 1: b } });
  assert.deepEqual(summary.g.fixed, [1]);
});

test('a later ok keeps the fix it approved', () => {
  const { fixes, summary } = mergeFindings([
    { gallery: 'g', round: 1, findings: [{ slot: 1, verdict: 'misfit', problem: 'low', correction: a }, { slot: 2, verdict: 'ok', problem: '' }] },
    { gallery: 'g', round: 2, findings: [{ slot: 1, verdict: 'ok', problem: '' }] },
  ]);
  assert.deepEqual(fixes, { g: { 1: a } });
  assert.deepEqual(summary, { g: { ok: [2], fixed: [1], unsure: [] } });
});

test('a later unsure keeps the earlier fix but reports the slot as unsure', () => {
  const { fixes, summary } = mergeFindings([
    { gallery: 'g', round: 1, findings: [{ slot: 1, verdict: 'misfit', problem: 'low', correction: a }] },
    { gallery: 'g', round: 2, findings: [{ slot: '1', verdict: 'misfit', problem: 'worse' }] },
  ]);
  assert.deepEqual(fixes, { g: { 1: a } });
  assert.deepEqual(summary, { g: { ok: [], fixed: [], unsure: [1] } });
});

test('existing fixes for slots without findings are kept', () => {
  const { fixes } = mergeFindings([{ gallery: 'g', round: 1, findings: [{ slot: 0, verdict: 'ok', problem: '' }] }], { g: { 5: b }, h: { 0: a } });
  assert.deepEqual(fixes, { g: { 5: b }, h: { 0: a } });
});

const wall = { center: [0, 1, 0], width: 1, height: 1, normal: [0, 1] };
const baselineFor = gallery => ({ [gallery]: [wall, wall, wall, wall, wall] });
const find = (gallery, correction) => [{ gallery, round: 1, findings: [{ slot: 1, verdict: 'misfit', problem: 'deep', correction }] }];

test('depth is clamped up to the floor in the scanned rooms only', () => {
  assert.deepEqual(DEPTH_FLOOR, { 'the-morning-room': -0.025, 'the-smoking-room': -0.025 });
  assert.equal(mergeFindings(find('the-morning-room', { depth: -0.05 }), {}, baselineFor('the-morning-room')).fixes['the-morning-room'][1].depth, -0.025);
  assert.equal(mergeFindings(find('the-smoking-room', { depth: -0.05 }), {}, baselineFor('the-smoking-room')).fixes['the-smoking-room'][1].depth, -0.025);
  assert.equal(mergeFindings(find('other', { depth: -0.05 }), {}, baselineFor('other')).fixes.other[1].depth, -0.05);
  assert.equal(mergeFindings(find('the-morning-room', { depth: -0.01 }), {}, baselineFor('the-morning-room')).fixes['the-morning-room'][1].depth, -0.01);
});

test('an out-of-limit correction is rejected naming the gallery and slot', () => {
  assert.throws(() => mergeFindings(find('g', { offset: [0.6, 0] }), {}, baselineFor('g')), /g.*slot 1.*offset/);
});

test('a correction for a slot missing from the baseline is rejected', () => {
  assert.throws(() => mergeFindings(find('g', a), {}, { g: [wall] }), /g.*slot 1.*baseline/);
});

test('an unknown verdict is an error', () => {
  assert.throws(() => mergeFindings([{ gallery: 'g', round: 1, findings: [{ slot: 0, verdict: 'fine' }] }]), /verdict/);
});

test('the CLI reads findings files and writes slot-fixes.json and summary.json', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slot-findings-'));
  mkdirSync(path.join(dir, 'g'));
  mkdirSync(path.join(dir, 'h'));
  writeFileSync(path.join(dir, 'g', 'findings-r1-0.json'), JSON.stringify([{ slot: 0, verdict: 'misfit', problem: 'low', correction: a }, { slot: 1, verdict: 'ok', problem: '' }]));
  writeFileSync(path.join(dir, 'g', 'findings-r2-0.json'), JSON.stringify([{ slot: 0, verdict: 'misfit', problem: 'still low', correction: b }]));
  writeFileSync(path.join(dir, 'g', '0.json'), '{}');
  writeFileSync(path.join(dir, 'h', 'findings-r1-1.json'), JSON.stringify([{ slot: 2, verdict: 'unsure', problem: 'dark' }]));
  const fixesPath = path.join(dir, 'slot-fixes.json');
  const baselinePath = path.join(dir, 'baseline.json');
  writeFileSync(baselinePath, JSON.stringify({ g: [wall, wall] }));
  writeFileSync(fixesPath, '{}\n');
  const result = spawnSync(process.execPath, [path.join(here, 'merge-findings.mjs'), '--dir', dir, '--fixes', fixesPath, '--baseline', baselinePath], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(fixesPath, 'utf8')), { g: { 0: b } });
  assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'summary.json'), 'utf8')), { g: { ok: [1], fixed: [0], unsure: [] }, h: { ok: [], fixed: [], unsure: [2] } });
});
