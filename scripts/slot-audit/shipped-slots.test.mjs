import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GALLERY_ARTWORK_SLOTS } from '../../packages/contracts/src/gallery-artwork-slots.ts';
import { applyFix, fixError, round } from './apply-fix.mjs';
import { DEPTH_FLOOR } from './merge-findings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = name => JSON.parse(readFileSync(path.join(here, name), 'utf8'));
const baseline = read('baseline-slots.json'), fixes = read('slot-fixes.json');

test('shipped galleries and slot counts match the baseline', () => {
  assert.deepEqual(Object.keys(GALLERY_ARTWORK_SLOTS).sort(), Object.keys(baseline).sort());
  for (const [gallery, slots] of Object.entries(baseline)) assert.equal(GALLERY_ARTWORK_SLOTS[gallery].length, slots.length, gallery);
});

test('every fix targets a known slot and passes fixError', () => {
  for (const [gallery, slotFixes] of Object.entries(fixes)) {
    assert.ok(baseline[gallery], `unknown gallery ${gallery}`);
    for (const [index, fix] of Object.entries(slotFixes)) {
      assert.ok(baseline[gallery][index], `unknown slot ${gallery}[${index}]`);
      assert.equal(fixError(baseline[gallery][index], fix), null, `${gallery}[${index}]`);
    }
  }
});

// The baseline is JSON, which has no -0; a few shipped lines spell it -0.0 (numerically identical), so compare through JSON.
const plain = value => JSON.parse(JSON.stringify(value));

test('shipped slots equal baseline plus fixes', () => {
  for (const [gallery, slots] of Object.entries(baseline)) {
    slots.forEach((slot, index) => {
      const fix = fixes[gallery]?.[index];
      const expected = fix ? round(applyFix(slot, fix)) : slot;
      assert.deepEqual(plain(GALLERY_ARTWORK_SLOTS[gallery][index]), plain(expected), `${gallery}[${index}]`);
    });
  }
});

test('no fix in a scanned room sits below its depth floor', () => {
  for (const [gallery, floor] of Object.entries(DEPTH_FLOOR)) {
    assert.ok(fixes[gallery], `${gallery} has fixes`);
    for (const [index, fix] of Object.entries(fixes[gallery])) assert.ok((fix.depth ?? 0) >= floor, `${gallery}[${index}] depth ${fix.depth} < ${floor}`);
  }
});
