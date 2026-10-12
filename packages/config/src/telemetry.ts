import { context, metrics, propagation, SpanKind, SpanStatusCode, trace } from "@opentelemetry/api";
import { ROUTES } from "@atelier/contracts/routes";

const meter = metrics.getMeter("atelier");
export const consumerFailures = meter.createCounter("atelier_consumer_failures");
export const outboxPending = meter.createObservableGauge("atelier_outbox_pending");
export const outboxExhausted = meter.createObservableGauge("atelier_outbox_exhausted");
export const readModelAge = meter.createObservableGauge("atelier_read_model_age_seconds");
export const dbPool = meter.createObservableGauge("atelier_db_pool_connections");
const requests = meter.createCounter("atelier_http_requests");
const duration = meter.createHistogram("atelier_http_duration_seconds", {
  unit: "s", advice: { explicitBucketBoundaries: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10] },
});

export function routeTemplate(path: string): string {
  const pathname = path.split("?", 1)[0];
  const parts = pathname.split("/");
  return (ROUTES.find(({ path: pattern }) => pattern === pathname) ?? ROUTES.find(({ path: pattern }) => {
    const expected = pattern.split("/");
    return parts.length === expected.length && expected.every((part, i) => part.startsWith("{") || part === parts[i]);
  }))?.path.replace(/\{([^}]+)\}/g, ":$1") ?? (["/health", "/ready"].includes(pathname) ? pathname : "unmatched");
}

export function recordHttp(method: string, route: string, code: number, seconds: number): void {
  const labels = { method, route, status: String(code) };
  requests.add(1, labels);
  duration.record(seconds, labels);
}

export async function traced<T>(name: string, work: () => Promise<T>): Promise<T> {
  return trace.getTracer("atelier").startActiveSpan(name, async (span) => {
    try { return await work(); }
    catch (error) { span.setStatus({ code: SpanStatusCode.ERROR }); throw error; }
    finally { span.end(); }
  });
}

export async function traceRequest<T>(method: string, route: string, headers: Record<string, string | string[] | undefined>, work: () => Promise<T>, status: () => number): Promise<T> {
  const parent = propagation.extract(context.active(), headers);
  return context.with(parent, () => trace.getTracer("atelier").startActiveSpan(`${method} ${route}`, {
    kind: SpanKind.SERVER, attributes: { "http.request.method": method, "http.route": route },
  }, async (span) => {
    const start = performance.now();
    try { return await work(); }
    finally {
      const code = status();
      recordHttp(method, route, code, (performance.now() - start) / 1000);
      span.setAttribute("http.response.status_code", code);
      if (code >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();
    }
  }));
}

// Only configured internal services receive trace context; external payment/image hosts receive none.
export function instrumentFetch(): void {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const internal = Object.entries(process.env).some(([key, value]) => {
      try { return key.endsWith("_SERVICE_URL") && value && new URL(value).origin === url.origin; } catch { return false; }
    });
    if (!internal) return original(input, init);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    return trace.getTracer("atelier").startActiveSpan(`${method} ${routeTemplate(url.pathname)}`, {
      kind: SpanKind.CLIENT, attributes: { "http.request.method": method, "http.route": routeTemplate(url.pathname) },
    }, async (span) => {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const carrier: Record<string, string> = {};
      propagation.inject(context.active(), carrier);
      for (const [key, value] of Object.entries(carrier)) headers.set(key, value);
      try {
        const response = await original(input, { ...init, headers });
        span.setAttribute("http.response.status_code", response.status);
        if (response.status >= 400) span.setStatus({ code: SpanStatusCode.ERROR });
        return response;
      } catch (error) { span.setStatus({ code: SpanStatusCode.ERROR }); throw error; }
      finally { span.end(); }
    });
  };
}
