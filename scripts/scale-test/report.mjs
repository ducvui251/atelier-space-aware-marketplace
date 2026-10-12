import { createHash } from 'node:crypto';

export function fingerprint(items) {
  const canonical = (value) => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;
  return createHash('sha256').update(JSON.stringify(canonical([...items].sort((a, b) => a.id.localeCompare(b.id))))).digest('hex');
}

export function summarize(samples, durationMs) {
  const durations = samples.map((sample) => sample.durationMs).sort((a, b) => a - b);
  const errors = { http: 0, transport: 0, content: 0 };
  const upstreams = {};
  for (const sample of samples) {
    if (sample.error) errors[sample.error]++;
    if (sample.upstream) upstreams[sample.upstream] = (upstreams[sample.upstream] ?? 0) + 1;
  }
  const successes = samples.length - Object.values(errors).reduce((a, b) => a + b, 0);
  return { requests: samples.length, successes, throughput: successes / (durationMs / 1000),
    p95Ms: durations.length ? durations[Math.ceil(durations.length * 0.95) - 1] : null, errors, upstreams };
}

export function summarizeResources(snapshots) {
  const containers = {};
  for (const { stats } of snapshots) for (const stat of stats) {
    const cpu = Number.parseFloat(stat.CPUPerc);
    const memoryPercent = Number.parseFloat(stat.MemPerc);
    if (!Number.isFinite(cpu) || !Number.isFinite(memoryPercent)) throw new Error('Invalid Docker resource sample');
    const item = containers[stat.Name] ??= { samples: 0, cpuSum: 0, peakCpuPercent: 0, peakMemoryPercent: 0, peakMemoryUsage: '' };
    item.samples++;
    item.cpuSum += cpu;
    item.peakCpuPercent = Math.max(item.peakCpuPercent, cpu);
    if (memoryPercent >= item.peakMemoryPercent) { item.peakMemoryPercent = memoryPercent; item.peakMemoryUsage = stat.MemUsage; }
  }
  return Object.fromEntries(Object.entries(containers).map(([name, item]) => [name, { samples: item.samples,
    averageCpuPercent: item.cpuSum / item.samples, peakCpuPercent: item.peakCpuPercent,
    peakMemoryPercent: item.peakMemoryPercent, peakMemoryUsage: item.peakMemoryUsage }]));
}

export function summarizePools(samples) {
  const instances = {};
  for (const sample of samples) for (const { address, lines } of sample.snapshots) for (const line of lines) {
    const match = line.match(/^atelier_db_pool_connections\{[^}]*state="(total|idle|waiting)"[^}]*\}\s+(\d+(?:\.\d+)?)$/);
    if (!match) continue;
    const state = instances[address] ??= {};
    const item = state[match[1]] ??= { samples: 0, sum: 0, peak: 0 };
    item.samples++;
    item.sum += Number(match[2]);
    item.peak = Math.max(item.peak, Number(match[2]));
  }
  if (!Object.keys(instances).length) throw new Error('No parseable DB pool measurements');
  return Object.fromEntries(Object.entries(instances).map(([address, states]) => [address,
    Object.fromEntries(Object.entries(states).map(([state, item]) => [state, { samples: item.samples, average: item.sum / item.samples, peak: item.peak }]))]));
}
