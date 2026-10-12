import { runOutboxPublisher } from "../src/outbox.ts";
runOutboxPublisher({ schema: "commerce", brokerUrl: process.env.EVENT_BROKER_URL, exchange: "integration.events", producer: "integration", pollIntervalMs: 100 });
process.send?.("ready");
