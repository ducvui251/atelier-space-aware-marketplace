import { consumeEvents } from "../src/consumer.ts";
import { insertNotification } from "../../../services/admin-service/src/infrastructure/admin-repository.ts";

let injectFailure = true;
process.on("message", (message) => {
  if (message === "repair") { injectFailure = false; process.send?.("repaired"); }
});

await consumeEvents({
  brokerUrl: process.env.EVENT_BROKER_URL,
  exchange: "integration.events",
  queue: process.env.TEST_QUEUE,
  routingKeys: ["integration.event"],
  dedupSchema: "admin",
  handler: async (event, client) => {
    await insertNotification({ type: "IntegrationTest", title: event.id }, client);
    if (injectFailure && event.payload.fail) throw new Error("Injected failure after mutation");
  },
  onReady: () => process.send?.("ready"),
});
