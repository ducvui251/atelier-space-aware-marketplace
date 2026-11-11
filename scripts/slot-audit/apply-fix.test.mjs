import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFix, fixError } from './apply-fix.mjs';

const base = { center: [0, 1, 0], width: 1, height: 1, normal: [0, 1] };
const close = (actual, expected) => expected.forEach((value, i) => assert.ok(Math.abs(actual[i] - value) < 1e-9, `${actual} vs ${expected}`));

test('offset, depth and size move along the slot axes and keep rotation absent', () => {
  const result = applyFix(base, { offset: [0.1, 0.2], depth: 0.05, width: 0.8 });
  close(result.center, [0.1, 1.2, 0.05]);
  assert.equal(result.width, 0.8);
  assert.equal(result.height, 1);
  assert.deepEqual(result.normal, [0, 1]);
  assert.equal('rotation' in result, false);
  assert.deepEqual(Object.keys(result), ['center', 'width', 'height', 'normal']);
  assert.deepEqual(base.center, [0, 1, 0]);
});

test('a slot facing +x moves right along -z and out along +x', () => {
  close(applyFix({ ...base, normal: [1, 0] }, { offset: [0.1, 0], depth: 0.05 }).center, [0.05, 1, -0.1]);
});

test('a slot rotation drives the axes when present', () => {
  const slot = { center: [0, 1, 0], width: 1, height: 1, normal: [-1, 0], rotation: [0, -90, 0] };
  close(applyFix(slot, { offset: [0.1, 0], depth: 0.05 }).center, [-0.05, 1, 0.1]);
});

test('rotationDelta composes in the slot frame and rewrites rotation and normal', () => {
  const result = applyFix(base, { rotationDelta: [0, 0, 10] });
  close(result.rotation, [0, 0, 10]);
  close(result.normal, [0, 1]);
  assert.deepEqual(Object.keys(result), ['center', 'width', 'height', 'normal', 'rotation']);
  const turned = applyFix({ ...base, normal: [1, 0], rotation: [0, 90, 0] }, { rotationDelta: [0, -10, 0] });
  close(turned.rotation, [0, 80, 0]);
  close(turned.normal, [Math.sin(80 * Math.PI / 180), Math.cos(80 * Math.PI / 180)]);
});

test('an outline survives unless the fix replaces it', () => {
  const outline = [[-0.5, 0], [-0.35, 0.35], [0, 0.5], [0.35, 0.35], [0.5, 0], [0.35, -0.35], [0, -0.5], [-0.35, -0.35]];
  const slot = { ...base, rotation: [0, 0, 0], outline };
  assert.deepEqual(applyFix(slot, { width: 0.9 }).outline, outline);
  assert.deepEqual(Object.keys(applyFix(slot, { width: 0.9 })), ['center', 'width', 'height', 'normal', 'rotation', 'outline']);
  const square = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  assert.deepEqual(applyFix(slot, { outline: square }).outline, square);
});

test('fixError enforces the limits', () => {
  assert.equal(fixError(base, {}), null);
  assert.equal(fixError(base, { offset: [0.5, -0.5], depth: -0.15, width: 1.5, height: 0.5, rotationDelta: [15, -15, 0] }), null);
  for (const fix of [{ offset: [0.6, 0] }, { offset: [0, -0.6] }, { depth: 0.2 }, { width: 1.6 }, { height: 0.4 }, { rotationDelta: [0, 0, 16] }, { offset: [0.1] }, { width: 'big' }, { depth: NaN }, { outline: [[0, 0]] }, { scale: 2 }]) {
    assert.equal(typeof fixError(base, fix), 'string', JSON.stringify(fix));
  }
});
