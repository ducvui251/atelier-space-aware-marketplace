import amqp from "amqplib";
import { query } from "@atelier/persistence";
import { routingKeyFor } from "./broker.ts";

export async function resetExhaustedOutbox(schema: string, eventId: string): Promise<boolean> {
  if (!["artist_artwork", "verification", "commerce"].includes(schema)) throw new Error("Invalid outbox schema");
  const rows = await query(`update ${schema}.event_outbox set attempts=0, last_error=null
    where id=$1::uuid and published_at is null returning id`, [eventId]);
  return rows.length > 0;
}

export async function replayDeadLetter(options: { brokerUrl: string; exchange: string; queue: string; eventId: string }): Promise<boolean> {
  if (!options.queue.endsWith(".dlq") || !options.eventId) throw new Error("An explicit DLQ and event ID are required");
  const connection = await amqp.connect(options.brokerUrl);
  const channel = await connection.createConfirmChannel();
  channel.on("error", () => undefined);
  try {
    const initial = await channel.checkQueue(options.queue);
    for (let i=0; i<initial.messageCount; i++) {
      const message = await channel.get(options.queue, { noAck: false });
      if (!message) break;
      let event: { id?: string; type?: string };
      try { event = JSON.parse(message.content.toString("utf8")); } catch { continue; }
      if (!event || typeof event !== "object") continue;
      if (event.id !== options.eventId || typeof event.type !== "string") continue;
      // Closing the channel requeues every unmatched message held during the scan.
      let unroutable = false;
      channel.once("return", () => { unroutable = true; });
      channel.publish(options.exchange, routingKeyFor(event.type), message.content, { ...message.properties, persistent: true, mandatory: true });
      await channel.waitForConfirms();
      if (unroutable) throw new Error("Replay has no destination queue; the DLQ message was retained");
      channel.ack(message);
      return true;
    }
    return false;
  } finally { try { await channel.close(); } finally { await connection.close(); } }
}
