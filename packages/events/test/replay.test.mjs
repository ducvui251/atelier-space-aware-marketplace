import assert from "node:assert/strict";
import test from "node:test";
import { replayDeadLetter, resetExhaustedOutbox } from "../src/replay.ts";

test("replay rejects an arbitrary schema or non-DLQ target before accessing dependencies", async () => {
  await assert.rejects(resetExhaustedOutbox("commerce;drop", "fixture"), /Invalid outbox schema/);
  await assert.rejects(replayDeadLetter({queue:"production",eventId:"fixture",brokerUrl:"invalid",exchange:"fixture"}), /explicit DLQ/);
  await assert.rejects(replayDeadLetter({queue:"fixture.dlq",eventId:"",brokerUrl:"invalid",exchange:"fixture"}), /event ID/);
});
