import assert from "node:assert/strict";
import test from "node:test";
import { SuspensionReportRequestSchema } from "@atelier/contracts";
import { nextReportAt } from "../src/infrastructure/suspension-report-repository.ts";

const now = new Date("2026-10-26T12:00:00.000Z");
const ago = (ms) => new Date(now.getTime() - ms).toISOString();
const HOUR = 3600_000;

test("a report message is trimmed and must be 1..1000 characters", () => {
  assert.equal(SuspensionReportRequestSchema.safeParse({ message: "   " }).success, false);
  assert.equal(SuspensionReportRequestSchema.safeParse({ message: "x".repeat(1001) }).success, false);
  assert.equal(SuspensionReportRequestSchema.safeParse({ message: "x".repeat(1000) }).success, true);
  assert.equal(SuspensionReportRequestSchema.parse({ message: "  please review  " }).message, "please review");
});

test("one report per 24 hours: allowed with no earlier report or once 24 h have passed", () => {
  assert.equal(nextReportAt(null, now), null);
  assert.equal(nextReportAt(ago(24 * HOUR), now), null);
  assert.equal(nextReportAt(ago(25 * HOUR), now), null);
});

test("a report 23h59m ago blocks until exactly 24 h after it", () => {
  const last = ago(23 * HOUR + 59 * 60_000);
  assert.equal(nextReportAt(last, now), new Date(new Date(last).getTime() + 24 * HOUR).toISOString());
});

test("Postgres-style timestamps are understood", () => {
  assert.equal(nextReportAt("2026-10-26 11:00:00.5+00", now), "2026-10-27T11:00:00.500Z");
});
