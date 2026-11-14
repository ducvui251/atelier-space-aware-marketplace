// Merges audit findings into slot-fixes.json and <dir>/summary.json.
//   node scripts/slot-audit/merge-findings.mjs [--dir .slot-audit] [--fixes scripts/slot-audit/slot-fixes.json] [--baseline scripts/slot-audit/baseline-slots.json]
// Reads <dir>/<gallery>/findings-r<round>-<chunk>.json: [{ slot, verdict: "ok"|"misfit"|"unsure", problem, correction }].
// Per slot the highest round decides: a misfit with a correction replaces the fix; a later ok keeps
// the fix it approved; unsure (or a misfit without a correction) keeps any earlier fix but is reported
// as unsure. Corrections are depth-clamped (DEPTH_FLOOR) and validated with fixError against the baseline. Fixes already in slot-fixes.json for slots without findings are kept.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixError } from './apply-fix.mjs';

const VERDICTS = ['ok', 'misfit', 'unsure'];
// The picture panel renders ~0.036 m in front of the slot, which in these scanned rooms is the blank canvas plane; deeper buries it.
export const DEPTH_FLOOR = { 'the-morning-room': -0.025, 'the-smoking-room': -0.025 };
const hasCorrection = correction => !!correction && typeof correction === 'object' && Object.keys(correction).length > 0;

export function mergeFindings(files, existing = {}, baseline = null) {
  const fixes = structuredClone(existing), summary = {};
  const ordered = [...files].sort((a, b) => a.round - b.round);
  const outcome = {};
  for (const { gallery, round, findings } of ordered) {
    for (const finding of findings) {
      const slot = Number(finding.slot);
      if (!Number.isInteger(slot) || slot < 0) throw Error(`${gallery} round ${round}: bad slot ${JSON.stringify(finding.slot)}`);
      if (!VERDICTS.includes(finding.verdict)) throw Error(`${gallery} round ${round} slot ${slot}: unknown verdict ${JSON.stringify(finding.verdict)}`);
      (outcome[gallery] ??= {})[slot] = finding.verdict === 'misfit' && hasCorrection(finding.correction) ? 'fixed' : finding.verdict === 'ok' ? 'ok' : 'unsure';
      if (outcome[gallery][slot] === 'fixed') {
        const correction = { ...finding.correction }, floor = DEPTH_FLOOR[gallery];
        if (floor !== undefined && typeof correction.depth === 'number' && correction.depth < floor) correction.depth = floor;
        if (baseline) {
          const base = baseline[gallery]?.[slot];
          if (!base) throw Error(`${gallery} slot ${slot}: not in the baseline`);
          const error = fixError(base, correction);
          if (error) throw Error(`${gallery} slot ${slot}: ${error}`);
        }
        (fixes[gallery] ??= {})[slot] = correction;
      }
    }
  }
  for (const [gallery, slots] of Object.entries(outcome)) {
    const lists = summary[gallery] = { ok: [], fixed: [], unsure: [] };
    for (const [slot, result] of Object.entries(slots)) {
      const kind = result === 'ok' && fixes[gallery]?.[slot] ? 'fixed' : result;
      lists[kind].push(Number(slot));
    }
    for (const list of Object.values(lists)) list.sort((a, b) => a - b);
  }
  return { fixes, summary };
}

function readFindings(dir) {
  const files = [];
  for (const gallery of readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)) {
    for (const name of readdirSync(path.join(dir, gallery))) {
      const match = /^findings-r(\d+)-[^/\\]+\.json$/.exec(name);
      if (match) files.push({ gallery, round: Number(match[1]), findings: JSON.parse(readFileSync(path.join(dir, gallery, name), 'utf8')) });
    }
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const options = { dir: '.slot-audit', fixes: path.join(here, 'slot-fixes.json'), baseline: path.join(here, 'baseline-slots.json') };
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg === '--dir') options.dir = process.argv[++i];
    else if (arg === '--fixes') options.fixes = process.argv[++i];
    else if (arg === '--baseline') options.baseline = process.argv[++i];
    else { console.error(`unknown argument ${arg}`); process.exit(1); }
  }
  const existing = existsSync(options.fixes) ? JSON.parse(readFileSync(options.fixes, 'utf8')) : {};
  const { fixes, summary } = mergeFindings(readFindings(options.dir), existing, JSON.parse(readFileSync(options.baseline, 'utf8')));
  writeFileSync(options.fixes, JSON.stringify(fixes, null, 2) + '\n');
  writeFileSync(path.join(options.dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  for (const [gallery, lists] of Object.entries(summary)) console.log(`${gallery}: ok ${lists.ok.length}, fixed ${lists.fixed.length}, unsure ${lists.unsure.length}`);
}
