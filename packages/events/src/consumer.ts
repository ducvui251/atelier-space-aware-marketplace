import { consumerFailures } from "@atelier/config/telemetry";
import { transaction, type PoolClient } from "@atelier/persistence";
import { declareConsumerQueue } from "./broker.ts";

export interface ConsumedEvent {
  id: string;
  type: string;
  version: string;
  occurredAt: string;
  correlationId: string;
  producer: string;
  payload: unknown;
}

export interface ConsumeEventsOptions {
  brokerUrl: string;
  exchange: string;
  /** Durable queue name, e.g. "atelier.catalog-discovery.v1". */
  queue: string;
  routingKeys: string[];
  /** Schema owning this consumer's processed_events dedup table. */
  dedupSchema: string;
  handler: (event: ConsumedEvent, client: PoolClient) => Promise<void>;
  /** Best-effort external effects; database changes belong in handler. */
  afterCommit?: (event: ConsumedEvent) => Promise<void>;
  /** Called once the queue/consumer is set up; useful for readiness checks. */
  onReady?: () => void;
  reconnectDelayMs?: number;
}

/**
 * Starts a durable consumer with at-least-once delivery and event-id
 * dedup (MICROSERVICE_100_PLAN.md section 6.3 step 7). A message that
 * fails processing is nacked without requeue, which — because the queue
 * is declared with x-dead-letter-exchange — routes it to `${queue}.dlq`
 * instead of looping forever against a poison message.
 *
 * Every failure mode — the initial connect, a lost connection, and a
 * failed reconnect attempt — schedules another attempt after
 * `reconnectDelayMs`. A broker that is down or mid-restart (e.g. its
 * container hostname briefly unresolvable) just means repeated retries
 * until it is reachable again; nothing here gives up permanently.
 */
export async function consumeEvents(options: ConsumeEventsOptions): Promise<void> {
  if (!/^[a-z_]+$/.test(options.dedupSchema)) throw new Error("Invalid dedup schema");
  const delay = options.reconnectDelayMs ?? 2000;

  async function connectAndConsume(): Promise<void> {
    let channel: Awaited<ReturnType<typeof declareConsumerQueue>>["channel"];
    let connection: Awaited<ReturnType<typeof declareConsumerQueue>>["connection"];
    try {
      ({ channel, connection } = await declareConsumerQueue(options.brokerUrl, options.exchange, options.queue, options.routingKeys));
    } catch (error) {
      console.error(`[events] consumer failed to connect, retrying in ${delay}ms: queue=${options.queue}`, error instanceof Error ? error.message : error);
      setTimeout(() => { connectAndConsume().catch(() => undefined); }, delay);
      return;
    }

    channel.prefetch(10);
    console.log(`[events] consumer connected: queue=${options.queue}`);

    let reconnectScheduled = false;
    function scheduleReconnect(reason: string) {
      if (reconnectScheduled) return;
      reconnectScheduled = true;
      console.error(`[events] consumer connection lost (${reason}), reconnecting in ${delay}ms: queue=${options.queue}`);
      setTimeout(() => { connectAndConsume().catch(() => undefined); }, delay);
    }
    connection.on("close", () => scheduleReconnect("close"));
    connection.on("error", (error: unknown) => console.error(`[events] connection error: queue=${options.queue}`, error instanceof Error ? error.message : error));

    await channel.consume(options.queue, async (message) => {
      if (!message) return;
      try {
        const event = JSON.parse(message.content.toString("utf8")) as ConsumedEvent;
        const processed = await transaction(async (client) => {
          const claimed = await client.query(
            `insert into ${options.dedupSchema}.processed_events (event_id, event_type) values ($1::uuid, $2) on conflict (event_id) do nothing returning event_id`,
            [event.id, event.type],
          );
          if (!claimed.rows.length) return false;
          await options.handler(event, client);
          return true;
        });
        channel.ack(message);
        if (processed && options.afterCommit) {
          // shortcut: external effects are best-effort, use an outbox if delivery becomes mandatory.
          try {
            await options.afterCommit(event);
          } catch (error) {
            console.error("[events] after-commit effect failed", error instanceof Error ? error.message : "unknown error");
          }
        }
      } catch {
        consumerFailures.add(1, { queue: options.queue });
        try {
          channel.nack(message, false, false);
        } catch {
          // A closed channel requeues unacknowledged deliveries; reconnect dedup handles a committed mutation.
          console.error(`[events] channel closed before acknowledgement: queue=${options.queue}`);
        }
      }
    });

    options.onReady?.();
  }

  await connectAndConsume();
}
