import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { httpPort, probeArgs } from './release.mjs';

// Read-only: this script never restarts, stops or changes a container.


// expectedImage is the digest reference the release recorded in current.json for this service (not the pushed commit:
// a push that does not rebuild the service keeps its old digest and therefore an older revision label).
// Rule order: restart loop is checked first (even before timeout), then pass, then the first unmet condition.
export function evaluate(history, expectedImage, timedOut) {
  const last = history.at(-1);
  if (!last) return { state: timedOut ? 'fail' : 'wait', reason: 'no samples' };
  if (last.restartCount - history[0].restartCount >= 2) return { state: 'fail', reason: `restart loop (RestartCount ${history[0].restartCount} -> ${last.restartCount})` };
  let reason = null;
  if (!last.running) reason = 'container is not running';
  else if (last.health !== 'healthy') reason = `Docker health is ${last.health}`;
  else if (last.image !== expectedImage) reason = `image ${last.image || '(none)'} is not the recorded ${expectedImage}`;
  else if (!last.endpointOk) reason = `service /health is not ok${last.detail ? ` (${last.detail})` : ''}`;
  else if (!last.viaGatewayOk) reason = 'web-gateway cannot reach the service /health';
  if (!reason) return { state: 'pass', reason: 'running, healthy, recorded image, endpoint ok via gateway' };
  return { state: timedOut ? 'fail' : 'wait', reason };
}

export function expectedImageFor(manifestPath, service) {
  let manifest;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch (error) { throw new Error(`Cannot read manifest ${manifestPath}: ${error.message}`); }
  const image = manifest?.images?.[service];
  if (typeof image !== 'string' || !image) throw new Error(`Manifest ${manifestPath} has no image recorded for service ${service}`);
  return image;
}

const text = value => String(value ?? '').trim();

const CALL_TIMEOUT_MS = 60000;

// Containers are found by compose labels so no compose file is needed; only ps/inspect/exec/logs are used.
export async function collect(service, project, gateway, exec = execFileSync, deadline = Infinity) {
  const run = (...args) => {
    const left = deadline - Date.now();
    const timeout = Math.max(1000, Math.min(CALL_TIMEOUT_MS, left));
    return text(exec('docker', args, { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] }));
  };
  const find = name => run('ps', '-aq', '--filter', `label=com.docker.compose.project=${project}`, '--filter', `label=com.docker.compose.service=${name}`).split(/\r?\n/)[0];
  const sample = { running: false, restartCount: 0, health: 'none', revision: '', image: '', endpointOk: false, viaGatewayOk: false, detail: '' };
  let id = '';
  try { id = find(service); } catch (error) { sample.detail = `ps failed: ${error.message}`; return sample; }
  if (!id) { sample.detail = 'no container'; return sample; }
  let info;
  try { info = JSON.parse(run('inspect', id))[0]; } catch (error) { sample.detail = `inspect failed: ${error.message}`; return sample; }
  sample.running = info.State?.Running === true;
  sample.restartCount = Number(info.RestartCount ?? 0);
  sample.health = info.State?.Health?.Status ?? 'none';
  sample.image = info.Config?.Image ?? '';
  sample.revision = info.Config?.Labels?.['org.opencontainers.image.revision'] ?? '';
  if (!sample.running) return sample;
  let port;
  try {
    const environment = Object.fromEntries((info.Config?.Env ?? []).map(entry => { const i = entry.indexOf('='); return [entry.slice(0, i), entry.slice(i + 1)]; }));
    port = httpPort(service, environment);
  } catch (error) { sample.detail = error.message; return sample; }
  try { run('exec', id, ...probeArgs(service, port, '/health')); sample.endpointOk = true; } catch (error) { sample.detail = `probe failed: ${text(error.stderr) || error.message}`.slice(0, 200); }
  const viaGateway = `fetch('http://${service}:${port}/health',{signal:AbortSignal.timeout(10000)}).then(async r=>{if(!r.ok)process.exit(1);const b=await r.json();if(b.status!=='ok')process.exit(1)}).catch(()=>process.exit(1))`;
  try { const gatewayId = find(gateway); if (gatewayId) { run('exec', gatewayId, 'node', '-e', viaGateway); sample.viaGatewayOk = true; } } catch { /* stays false */ }
  return sample;
}

export function parseArgs(argv) {
  const positional = [];
  const options = { gateway: 'web-gateway', timeout: 900, interval: 15 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { const key = argv[i].slice(2); if (!(key in options) && key !== 'project' && key !== 'manifest') throw new Error(`Unknown option: ${argv[i]}`); options[key] = argv[++i]; } else positional.push(argv[i]);
  }
  const [service, commit] = positional;
  if (!service || !commit || !options.project || !options.manifest) throw new Error('Usage: node scripts/verify-service-live.mjs <service> <commit> --project <p> --manifest <current.json> [--gateway web-gateway] [--timeout 900] [--interval 15]');
  const timeout = Number(options.timeout), interval = Number(options.interval);
  if (!Number.isFinite(timeout) || timeout <= 0) throw new Error(`--timeout must be a positive number of seconds, got: ${options.timeout}`);
  if (!Number.isFinite(interval) || interval <= 0) throw new Error(`--interval must be a positive number of seconds, got: ${options.interval}`);
  return { service, commit, project: options.project, manifest: options.manifest, gateway: options.gateway, timeout, interval };
}

const sleep = ms => new Promise(done => setTimeout(done, ms));

async function main() {
  const { service, commit, project, manifest, gateway, timeout, interval } = parseArgs(process.argv.slice(2));
  const expectedImage = expectedImageFor(manifest, service);
  const start = Date.now();
  const deadline = start + timeout * 1000;
  const history = [];
  for (;;) {
    history.push(await collect(service, project, gateway, execFileSync, deadline));
    const timedOut = (Date.now() - start) / 1000 >= timeout;
    const result = evaluate(history, expectedImage, timedOut);
    const s = history.at(-1);
    console.log(`[${Math.round((Date.now() - start) / 1000)}s] ${service}: ${result.state} - ${result.reason} (pushed commit ${commit.slice(0, 12)}, expected image ${expectedImage}, running=${s.running} health=${s.health} restarts=${s.restartCount} label revision=${s.revision.slice(0, 12)})`);
    if (result.state === 'pass') return;
    if (result.state === 'fail') {
      try {
        const opts = { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] };
        const id = text(execFileSync('docker', ['ps', '-aq', '--filter', `label=com.docker.compose.project=${project}`, '--filter', `label=com.docker.compose.service=${service}`], opts)).split(/\r?\n/)[0];
        if (id) console.log(execFileSync('docker', ['logs', '--tail', '40', id], opts));
      } catch (error) { console.log(`Could not read logs: ${error.message}`); }
      process.exitCode = 1;
      return;
    }
    await sleep(Math.min(interval * 1000, Math.max(0, deadline - Date.now())));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
