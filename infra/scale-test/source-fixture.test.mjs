import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const token = "isolated-fixture-self-check";
const child = spawn(process.execPath, ["--experimental-strip-types", fileURLToPath(new URL("./source-fixture.mts", import.meta.url))], {
  env: { ...process.env, ATELIER_INTERNAL_SERVICE_TOKEN: token }, stdio: "inherit",
});
try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try { ready = (await fetch("http://127.0.0.1:4103/health")).ok; } catch { /* Wait for startup. */ }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert(ready, "fixture startup");
  const headers = { "x-service-token": token };
  const base = "http://127.0.0.1:4103";
  const { items, total } = await (await fetch(`${base}/v1/artist-artwork/artworks`, { headers })).json();
  const fixture = await (await fetch(`${base}/fixture`, { headers })).json();
  assert.equal(total, 240);
  assert.equal(items.length, 240);
  assert.deepEqual(fixture.ids, items.map(({ id }) => id));
  assert.equal(fixture.sha256, createHash("sha256").update(JSON.stringify(items)).digest("hex"));
  assert.equal((await fetch(`${base}/fixture`)).status, 401);
  assert.equal((await fetch(`${base}/fixture`, { method: "POST", headers })).status, 405);
  assert.deepEqual(await (await fetch(`${base}/v1/artist-artwork/artworks/${items[0].id}`, { headers })).json(), items[0]);
  console.log("fixture: 240 validated records, stable hash, auth and read-only checks passed");
} finally {
  child.kill();
  await once(child, "exit");
}
