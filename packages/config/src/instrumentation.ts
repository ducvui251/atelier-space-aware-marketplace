import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { PrometheusExporter } from "@opentelemetry/exporter-prometheus";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { metrics, SpanKind } from "@opentelemetry/api";
import { BatchSpanProcessor, type ReadableSpan } from "@opentelemetry/sdk-trace-base";

let sdk: NodeSDK | undefined;
export async function initializeTelemetry(service = process.env.OTEL_SERVICE_NAME ?? "atelier"): Promise<void> {
  if (sdk || process.env.ATELIER_TELEMETRY_ENABLED !== "true") return;
  const exporter = new PrometheusExporter({ port: Number(process.env.OTEL_METRICS_PORT ?? 9464), host: process.env.OTEL_METRICS_HOST ?? "0.0.0.0" });
  const traces = new OTLPTraceExporter({ timeoutMillis: 1000 });
  const safeExporter = {
    export(spans: ReadableSpan[], callback: Parameters<OTLPTraceExporter["export"]>[1]) {
      traces.export(spans.filter((span) => span.instrumentationScope.name === "atelier" || span.kind === SpanKind.SERVER).map((span) => ({
        ...span,
        name: span.instrumentationScope.name === "atelier" ? span.name : `${span.attributes["http.method"] ?? "HTTP"} ${span.attributes["http.route"] ?? span.attributes["next.route"] ?? "unmatched"}`,
        attributes: Object.fromEntries(Object.entries(span.attributes).filter(([key]) => ["http.request.method", "http.route", "http.response.status_code", "http.method", "http.status_code", "next.route"].includes(key))),
        status: { code: span.status.code },
        events: [], links: [],
        spanContext: () => span.spanContext(),
      })), callback);
    },
    shutdown: () => traces.shutdown(),
  };
  sdk = new NodeSDK({
    resource: resourceFromAttributes({ "service.name": service }),
    autoDetectResources: false,
    spanProcessors: [new BatchSpanProcessor(safeExporter, { scheduledDelayMillis: 1000, exportTimeoutMillis: 1500 }), {
      onStart() {},
      onEnd(span: ReadableSpan) {
        if (span.instrumentationScope.name === "atelier" || span.kind !== SpanKind.SERVER) return;
        void import("./telemetry.ts").then(({ recordHttp }) => recordHttp(
          String(span.attributes["http.method"] ?? "HTTP"),
          String(span.attributes["http.route"] ?? span.attributes["next.route"] ?? "unmatched"),
          Number(span.attributes["http.status_code"] ?? 200),
          span.duration[0] + span.duration[1] / 1e9,
        ));
      },
      forceFlush: async () => {}, shutdown: async () => {},
    }],
    metricReaders: [exporter],
  });
  sdk.start();
  const meter = metrics.getMeter("atelier");
  meter.createObservableGauge("atelier_process_memory_bytes").addCallback((result) => result.observe(process.memoryUsage().rss));
  meter.createObservableCounter("atelier_process_cpu_seconds").addCallback((result) => {
    const cpu = process.cpuUsage(); result.observe((cpu.user + cpu.system) / 1e6);
  });
  const { instrumentFetch } = await import("./telemetry.ts");
  instrumentFetch();
}

export async function shutdownTelemetry(): Promise<void> {
  try { await sdk?.shutdown(); } catch { /* Export failure must not prevent application shutdown. */ }
}
await initializeTelemetry();
