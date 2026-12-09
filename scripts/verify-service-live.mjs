import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { httpPort, probeArgs } from './release.mjs';

// Read-only: this script never restarts, stops or changes a container.


export function evaluate(history, expectedCommit, timedOut) {
  const last = history.at(-1);
  if (!last) return { state: timedOut ? 'fail' : 'wait', reason: 'no samples' };
  if (last.restartCount - history[0].restartCount >= 2) return { state: 'fail', reason: `restart loop (RestartCount ${history[0].restartCount} -> ${last.restartCount})` };
  let reason = null;
  if (!last.running) reason = 'container is not running';
  else if (last.health !== 'healthy') reason = `Docker health is ${last.health}`;
  else if (last.revision !== expectedCommit) reason = `revision ${last.revision || '(none)'} is not the expected ${expectedCommit}`;
  else if (!last.endpointOk) reason = `service /health is not ok${last.detail ? ` (${last.detail})` : ''}`;
  else if (!last.viaGatewayOk) reason = 'web-gateway cannot reach the service /health';
  if (!reason) return { state: 'pass', reason: 'running, healthy, expected revision, endpoint ok via gateway' };
  return { state: timedOut ? 'fail' : 'wait', reason };
}

const text = value => String(value ?? '').trim();

export async function collect(service, project, gateway, exec = execFileSync) {
  const run = (...args) => text(exec('docker', args, { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }));
  const sample = { running: false, restartCount: 0, health: 'none', revision: '', endpointOk: false, viaGatewayOk: false, detail: '' };
  let id = '';
  try { id = run('compose', '-p', project, 'ps', '-q', service).split(/\r?\n/)[0]; } catch (error) { sample.detail = `ps failed: ${error.message}`; return sample; }
  if (!id) { sample.detail = 'no container'; return sample; }
  let info;
  try { info = JSON.parse(run('inspect', id))[0]; } catch (error) { sample.detail = `inspect failed: ${error.message}`; return sample; }
  sample.running = info.State?.Running === true;
  sample.restartCount = Number(info.RestartCount ?? 0);
  sample.health = info.State?.Health?.Status ?? 'none';
  sample.revision = info.Config?.Labels?.['org.opencontainers.image.revision'] ?? '';
  if (!sample.running) return sample;
  let port;
  try {
    const environment = Object.fromEntries((info.Config?.Env ?? []).map(entry => { const i = entry.indexOf('='); return [entry.slice(0, i), entry.slice(i + 1)]; }));
    port = httpPort(service, environment);
  } catch (error) { sample.detail = error.message; return sample; }
  try { run('compose', '-p', project, 'exec', '-T', service, ...probeArgs(service, port, '/health')); sample.endpointOk = true; } catch (error) { sample.detail = `probe failed: ${text(error.stderr) || error.message}`.slice(0, 200); }
  const viaGateway = `fetch('http://${service}:${port}/health',{signal:AbortSignal.timeout(10000)}).then(async r=>{if(!r.ok)process.exit(1);const b=await r.json();if(b.status!=='ok')process.exit(1)}).catch(()=>process.exit(1))`;
  try { run('compose', '-p', project, 'exec', '-T', gateway, 'node', '-e', viaGateway); sample.viaGatewayOk = true; } catch { /* stays false */ }
  return sample;
}

function parseArgs(argv) {
  const positional = [];
  const options = { gateway: 'web-gateway', timeout: 900, interval: 15 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { const key = argv[i].slice(2); if (!(key in options) && key !== 'project') throw new Error(`Unknown option: ${argv[i]}`); options[key] = argv[++i]; } else positional.push(argv[i]);
  }
  const [service, commit] = positional;
  if (!service || !commit || !options.project) throw new Error('Usage: node scripts/verify-service-live.mjs <service> <commit> --project <p> [--gateway web-gateway] [--timeout 900] [--interval 15]');
  return { service, commit, project: options.project, gateway: options.gateway, timeout: Number(options.timeout), interval: Number(options.interval) };
}

const sleep = ms => new Promise(done => setTimeout(done, ms));

async function main() {
  const { service, commit, project, gateway, timeout, interval } = parseArgs(process.argv.slice(2));
  const start = Date.now();
  const history = [];
  for (;;) {
    history.push(await collect(service, project, gateway));
    const timedOut = (Date.now() - start) / 1000 >= timeout;
    const result = evaluate(history, commit, timedOut);
    const s = history.at(-1);
    console.log(`[${Math.round((Date.now() - start) / 1000)}s] ${service}: ${result.state} - ${result.reason} (running=${s.running} health=${s.health} restarts=${s.restartCount} revision=${s.revision.slice(0, 12)})`);
    if (result.state === 'pass') return;
    if (result.state === 'fail') {
      try {
        const id = text(execFileSync('docker', ['compose', '-p', project, 'ps', '-aq', service], { encoding: 'utf8' })).split(/\r?\n/)[0];
        if (id) console.log(execFileSync('docker', ['logs', '--tail', '40', id], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
      } catch (error) { console.log(`Could not read logs: ${error.message}`); }
      process.exitCode = 1;
      return;
    }
    await sleep(interval * 1000);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
