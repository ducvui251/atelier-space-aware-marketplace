import assert from "node:assert/strict";
import test from "node:test";
import { getPool, query, transaction } from "@atelier/persistence";
import { createReconciler, lastSuccessfulSync, lockArtworkRefresh } from "../src/infrastructure/reconciliation.ts";
import { listReadModel, upsertReadModelArtwork } from "../src/infrastructure/read-model-repository.ts";

if (process.env.ATELIER_INTEGRATION !== "1" || !new Set(["/atelier_test", "/atelier_scale_test", "/atelier_integration_test"]).has(new URL(process.env.DATABASE_URL ?? "http://missing").pathname)) {
  throw new Error("Use the isolated scale/integration database with ATELIER_INTEGRATION=1");
}
process.env.DB_POOL_MAX = "2";
const pool = getPool();
const reconcile = (source, connect) => createReconciler(source, connect, 0);
const artwork = { id: "11111111-1111-4111-8111-111111111111", title: "Scale lock fixture", verificationStatus: "verified", availability: "available" };
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };

test("real PostgreSQL reconciliation leadership, readiness, transaction ordering and recovery", async (t) => {
  try {
    await t.test("only leader fetches; follower sees shared success including empty snapshots", async () => {
      const fetched = deferred();
      const finish = deferred();
      const leader = reconcile(async () => { fetched.resolve(); await finish.promise; return [artwork]; });
      const running = leader();
      await fetched.promise;
      assert.equal(await reconcile(() => { throw new Error("follower fetched"); })(), false);
      finish.resolve();
      assert.equal(await running, true);
      assert.ok(await lastSuccessfulSync() > 0);
      assert.equal((await listReadModel())[0].availability, "available");
      assert.equal(await createReconciler(() => { throw new Error("recent snapshot fetched twice"); })(), false);
      await reconcile(async () => [])();
      assert.equal((await listReadModel()).length, 0);
      assert.ok(await lastSuccessfulSync() > 0);
    });

    await t.test("event fetch waits for snapshot commit and cannot be overwritten by it", async () => {
      const fetched = deferred();
      const finish = deferred();
      const running = reconcile(async () => { fetched.resolve(); await finish.promise; return [artwork]; })();
      await fetched.promise;
      let eventFetched = false;
      const lockStarted = deferred();
      const event = transaction(async (client) => {
        lockStarted.resolve();
        await lockArtworkRefresh(client);
        eventFetched = true;
        await upsertReadModelArtwork({ ...artwork, availability: "sold" }, client);
      });
      await lockStarted.promise;
      await new Promise(setImmediate);
      assert.equal(eventFetched, false);
      finish.resolve();
      await Promise.all([running, event]);
      assert.equal((await listReadModel())[0].availability, "sold");
    });

    await t.test("failed replacement rolls back rows and success timestamp", async () => {
      const before = await lastSuccessfulSync();
      await assert.rejects(reconcile(async () => [{ ...artwork, availability: "available" }, { ...artwork, id: "not-a-uuid" }])());
      assert.equal((await listReadModel())[0].availability, "sold");
      assert.equal(await lastSuccessfulSync(), before);
      assert.equal(await reconcile(async () => [artwork])(), true);
    });

    await t.test("exhausted pool queues one tick and recovers after release", async () => {
      const first = await pool.connect();
      const second = await pool.connect();
      const sync = reconcile(async () => [artwork]);
      const running = sync();
      assert.equal(await sync(), false);
      assert.equal(pool.waitingCount, 1);
      first.release();
      second.release();
      assert.equal(await running, true);
      assert.equal(pool.waitingCount, 0);
    });

    await t.test("lost leader connection releases the lock and never writes its stale snapshot", async () => {
      const fetched = deferred();
      const finish = deferred();
      let pid;
      const running = reconcile(async () => { fetched.resolve(); await finish.promise; return [{ ...artwork, availability: "sold" }]; }, async () => {
        const client = await pool.connect();
        pid = (await client.query("select pg_backend_pid() as pid")).rows[0].pid;
        return client;
      })();
      const rejected = assert.rejects(running);
      await fetched.promise;
      await query("select pg_terminate_backend($1)", [pid]);
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.equal(await reconcile(async () => [artwork])(), true);
      finish.resolve();
      await rejected;
      assert.equal((await listReadModel())[0].availability, "available");
    });
  } finally {
    await pool.end();
  }
});
