import { getPool } from "@atelier/persistence";
import { replayDeadLetter, resetExhaustedOutbox } from "./replay.ts";

const [kind, target, eventId] = process.argv.slice(2);
if (!eventId || !target || !["outbox", "dlq"].includes(kind)) throw new Error("Usage: replay-event.ts outbox <owned-schema> <event-id> | dlq <queue.dlq> <event-id>");
if (kind === "dlq" && !process.env.EVENT_BROKER_URL) throw new Error("EVENT_BROKER_URL is required");
try {
  const replayed = kind === "outbox"
    ? await resetExhaustedOutbox(target, eventId)
    : await replayDeadLetter({ brokerUrl: process.env.EVENT_BROKER_URL ?? "", exchange: process.env.EVENT_EXCHANGE ?? "atelier.events.v1", queue: target, eventId });
  console.log(JSON.stringify({ eventId, replayed }));
  if (!replayed) process.exitCode = 1;
} finally { if (kind === "outbox") await getPool().end(); }
