import { spawn, execFileSync } from 'node:child_process';
import { mkdir, writeFile, appendFile, readFile, open } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarizeResources, summarizePools } from './report.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const project = 'atelier-scale-test';
const compose = ['compose', '--project-name', project, '-f', path.join(root, 'docker-compose.scale-test.yml')];
const output = path.resolve(root, process.env.SCALE_REPORT_DIR ?? '.runtime-logs/scale-test');
const env = { ...process.env, SCALE_REPORT_DIR: output.replaceAll('\\', '/') };
const docker = (args) => execFileSync('docker', args, { cwd: root, env, encoding: 'utf8', timeout: 120000 });
const dc = (args) => docker([...compose, ...args]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function prepare(args) {
  const child = spawn('docker', [...compose, ...args], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', (chunk) => { logs += chunk; });
  child.stderr.on('data', (chunk) => { logs += chunk; });
  const timer = setTimeout(() => child.kill(), 1800000);
  const code = await new Promise((resolve, reject) => { child.on('close', resolve); child.on('error', reject); }).finally(() => clearTimeout(timer));
  await appendFile(path.join(output, 'preparation.log'), logs);
  if (code !== 0) throw new Error('Compose preparation failed; inspect preparation.log');
}
const config = JSON.parse(dc(['--profile', 'load', 'config', '--format', 'json']));
if (config.name !== project || !config.services['source-fixture'] || !config.services['catalog-proxy'] || !config.services['load-test']) throw new Error('Refusing non-isolated Compose topology');
for (const name of ['postgres', 'message-broker', 'catalog-discovery-service']) {
  if (config.services[name]?.ports?.length) throw new Error(`Refusing published backend ${name}`);
}
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'configuration.json'), JSON.stringify(config, null, 2));
await writeFile(path.join(output, 'environment.txt'), docker(['info', '--format', '{{json .}}']));
const results = [];
let stoppedReplica = false;

async function measure(replicas, concurrency, failover = false) {
  const label = failover ? 'failover' : `replicas-${replicas}-concurrency-${concurrency}`;
  for (const suffix of ['resources.jsonl', 'pool.jsonl']) await writeFile(path.join(output, `${label}-${suffix}`), '');
  const ids = dc(['ps', '-q', 'catalog-discovery-service']).trim().split(/\s+/).filter(Boolean);
  if (ids.length !== replicas) throw new Error(`Expected ${replicas} replicas, found ${ids.length}`);
  await writeFile(path.join(output, `${label}-containers.json`), docker(['inspect', ...ids]));
  const loadName = `${project}-load-${label}`;
  const child = spawn('docker', [...compose, 'run', '--no-deps', '--name', loadName, '--rm', '-T', '-e', `CONCURRENCY=${concurrency}`, '-e', `OUTPUT_FILE=/results/${label}.json`, 'load-test'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', (chunk) => { logs += chunk; });
  child.stderr.on('data', (chunk) => { logs += chunk; });
  const completed = new Promise((resolve, reject) => { child.on('error', reject); child.on('close', resolve); });
  let finished = false;
  completed.then(() => { finished = true; });
  const start = Date.now();
  let stopped = false;
  let monitoringError;
  try {
    while (!finished) {
      let loadRunning = false;
      try { loadRunning = JSON.parse(docker(['inspect', loadName]))[0].State.Running; } catch { /* Wait for the one-off container startup. */ }
      if (!loadRunning) {
        await sleep(100);
        if (finished) break;
        if (Date.now() - start > 30000) throw new Error('Load container failed to start');
        await sleep(1000);
        continue;
      }
      await appendFile(path.join(output, `${label}-resources.jsonl`), JSON.stringify({ at: new Date().toISOString(), stats: docker(['stats', '--no-stream', '--format', '{{json .}}', ...ids]).trim().split('\n').filter(Boolean).map(JSON.parse) }) + '\n');
      try { await appendFile(path.join(output, `${label}-pool.jsonl`), docker(['exec', loadName, 'node', '/load/snapshot.mjs'])); }
      catch (error) {
        await sleep(100);
        if (finished) break;
        throw error;
      }
      if (failover && !stopped && Date.now() - start >= 60000) {
        const labels = JSON.parse(docker(['inspect', ids[1]]))[0].Config.Labels;
        if (labels['com.docker.compose.project'] !== project || labels['com.docker.compose.service'] !== 'catalog-discovery-service') throw new Error('Refusing to stop container outside isolated Catalog');
        docker(['stop', '--time', '10', ids[1]]);
        await writeFile(path.join(output, 'failover-stop.json'), JSON.stringify({ at: new Date().toISOString(), container: ids[1] }));
        stopped = true;
        stoppedReplica = true;
      }
      if (Date.now() - start > 240000) throw new Error('Finite benchmark deadline exceeded');
      await sleep(5000);
    }
  } catch (error) {
    monitoringError = error;
    child.kill();
    try {
      const labels = JSON.parse(docker(['inspect', loadName]))[0].Config.Labels;
      if (labels['com.docker.compose.project'] === project && labels['com.docker.compose.service'] === 'load-test') docker(['rm', '-f', loadName]);
    } catch { /* The one-off container may already have exited. */ }
  }
  const code = await completed;
  await writeFile(path.join(output, `${label}.log`), logs);
  const serviceLog = await open(path.join(output, `${label}-services.log`), 'w');
  try {
    execFileSync('docker', [...compose, 'logs', '--no-color', '--since', '5m'], { cwd: root, env, timeout: 120000, stdio: ['ignore', serviceLog.fd, serviceLog.fd] });
  } finally { await serviceLog.close(); }
  if (monitoringError) throw monitoringError;
  const report = JSON.parse(await readFile(path.join(output, `${label}.json`), 'utf8'));
  if (results.length && report.expectedFingerprint !== results[0].expectedFingerprint) throw new Error('Fixture changed between measurement cases');
  report.replicas = replicas;
  report.failover = failover;
  const resources = (await readFile(path.join(output, `${label}-resources.jsonl`), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
  const measuredFrom = Date.parse(report.startedAt) + report.warmupMs;
  report.resources = summarizeResources(resources.filter((sample) => Date.parse(sample.at) >= measuredFrom && Date.parse(sample.at) < measuredFrom + report.measuredMs));
  report.poolTelemetryFile = `${label}-pool.jsonl`;
  const pools = (await readFile(path.join(output, report.poolTelemetryFile), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
  report.pools = summarizePools(pools.filter((sample) => Date.parse(sample.at) >= measuredFrom && Date.parse(sample.at) < measuredFrom + report.measuredMs));
  results.push(report);
  if (Object.keys(report.upstreams).length < replicas) throw new Error(`${label}: missing replica request evidence`);
  if (!failover && code !== 0) throw new Error(`${label}: load failed; inspect report`);
  if (failover) {
    if (!stopped || report.errors.content) throw new Error('Failover stop/content acceptance failed');
    const tail = Array.from({ length: 30 }, (_, index) => report.timeline[index + 90]);
    if (tail.some((bucket) => !bucket || !bucket.successes || bucket.errors || Object.keys(bucket.upstreams).length !== 1)) throw new Error('Failover lacks uninterrupted successful requests on surviving replica');
  }
}

try {
  await prepare(['build', 'load-test', 'catalog-discovery-service']);
  for (const replicas of [1, 2]) {
    await prepare(['up', '-d', '--wait', '--wait-timeout', '180', '--scale', `catalog-discovery-service=${replicas}`]);
    for (const concurrency of [1, 10, 25]) await measure(replicas, concurrency);
  }
  await measure(2, 10, true);
} finally {
  await writeFile(path.join(output, 'summary.json'), JSON.stringify(results, null, 2));
  if (stoppedReplica) dc(['up', '-d', '--no-deps', '--scale', 'catalog-discovery-service=2', 'catalog-discovery-service']);
}
