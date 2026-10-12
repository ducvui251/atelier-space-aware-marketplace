import { lookup } from 'node:dns/promises';
const addresses = await lookup('catalog-discovery-service', { all: true });
const snapshots = await Promise.all(addresses.map(async ({ address }) => {
  const response = await fetch(`http://${address}:9464/metrics`, { signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error(`Metrics HTTP ${response.status}`);
  const metrics = await response.text();
  const lines = metrics.split('\n').filter((line) => !line.startsWith('#') && /atelier_db_pool_connections|process_cpu|process_resident|process_memory/.test(line));
  if (!lines.some((line) => line.startsWith('atelier_db_pool_connections'))) throw new Error('DB pool telemetry missing');
  return { address, lines };
}));
console.log(JSON.stringify({ at: new Date().toISOString(), snapshots }));
