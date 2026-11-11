// Rewrites fixed artwork slots in place: for every fix in slot-fixes.json, the slot's line in
// gallery-artwork-slots.ts or new-gallery-artwork-slots.ts becomes applyFix(baseline slot, fix).
// Other lines stay byte-identical; slot order and count never change. Nothing is written on any error.
//   node scripts/slot-audit/apply-fixes.mjs [--fixes f] [--baseline f] [--target file ...]
//   node scripts/slot-audit/apply-fixes.mjs --refresh-baseline <gallery ...>
// --refresh-baseline copies the galleries' current lines into baseline-slots.json (after regenerating them).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyFix, fixError } from './apply-fix.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const contracts = path.resolve(here, '../../packages/contracts/src');
const options = { fixes: path.join(here, 'slot-fixes.json'), baseline: path.join(here, 'baseline-slots.json'), targets: [], refresh: null };
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === '--fixes') options.fixes = process.argv[++i];
  else if (arg === '--baseline') options.baseline = process.argv[++i];
  else if (arg === '--target') options.targets.push(process.argv[++i]);
  else if (arg === '--refresh-baseline') options.refresh = process.argv.slice(i + 1), i = process.argv.length;
  else fail(`unknown argument ${arg}`);
}
if (!options.targets.length) options.targets = ['gallery-artwork-slots.ts', 'new-gallery-artwork-slots.ts'].map(name => path.join(contracts, name));

function fail(message) {
  console.error(message);
  process.exit(1);
}

// Each line keeps its own ending: split on \n, a trailing \r stays outside the content we touch.
function parse(file) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const galleries = new Map();
  let current = null;
  lines.forEach((raw, index) => {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const header = /^ {2}("[^"]+"): \[$/.exec(line);
    if (header) galleries.set(current = JSON.parse(header[1]), []);
    else if (current && /^ {2}\],?$/.test(line)) current = null;
    else if (current) {
      const slot = /^( +)(\{.*\}),$/.exec(line);
      if (!slot) fail(`${file}:${index + 1}: expected one slot per line in "${current}"`);
      galleries.get(current).push({ index, indent: slot[1], slot: JSON.parse(slot[2]) });
    }
  });
  return { file, lines, galleries };
}

const round = value => Array.isArray(value) ? value.map(round) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, round(item)])) : typeof value === 'number' ? Number(value.toFixed(6)) || 0 : value;
const files = options.targets.map(parse);
const locate = gallery => files.find(file => file.galleries.has(gallery));

if (options.refresh) {
  if (!options.refresh.length) fail('--refresh-baseline needs at least one gallery id');
  let baseline = {};
  try { baseline = JSON.parse(readFileSync(options.baseline, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const gallery of options.refresh) {
    const file = locate(gallery);
    if (!file) fail(`unknown gallery "${gallery}"`);
    baseline[gallery] = file.galleries.get(gallery).map(entry => entry.slot);
  }
  const body = Object.entries(baseline).map(([gallery, slots]) => `  ${JSON.stringify(gallery)}: [\n${slots.map(slot => '    ' + JSON.stringify(slot)).join(',\n')}\n  ]`).join(',\n');
  writeFileSync(options.baseline, `{\n${body}\n}\n`);
  console.log(`baseline refreshed: ${options.refresh.join(', ')}`);
  process.exit(0);
}

const fixes = JSON.parse(readFileSync(options.fixes, 'utf8'));
const baseline = JSON.parse(readFileSync(options.baseline, 'utf8'));
const changed = new Set();
let count = 0;
for (const [gallery, slotFixes] of Object.entries(fixes)) {
  const file = locate(gallery), slots = baseline[gallery];
  if (!file || !slots) fail(`unknown gallery "${gallery}"`);
  const entries = file.galleries.get(gallery);
  if (entries.length !== slots.length) fail(`"${gallery}" has ${entries.length} slots in ${file.file} but ${slots.length} in the baseline`);
  for (const [key, fix] of Object.entries(slotFixes)) {
    if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= slots.length) fail(`unknown slot ${gallery}[${key}]`);
    const error = fixError(slots[key], fix);
    if (error) fail(`${gallery}[${key}]: ${error}`);
    const entry = entries[key], ending = file.lines[entry.index].endsWith('\r') ? '\r' : '';
    file.lines[entry.index] = `${entry.indent}${JSON.stringify(round(applyFix(slots[key], fix)))},${ending}`;
    changed.add(file);
    count++;
  }
}
for (const file of changed) writeFileSync(file.file, file.lines.join('\n'));
console.log(`applied ${count} slot fix(es)`);
