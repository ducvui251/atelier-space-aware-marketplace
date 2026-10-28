import { signActor, type Actor } from "@atelier/config/principal";
import { getServiceConfig } from "@atelier/config";
import type { ServiceName } from "@atelier/contracts";

export class ServiceClientError extends Error {
  readonly service: ServiceName;
  readonly status: number;
  readonly correlationId: string;
  /** The service's JSON error body, for the rare caller that needs a field beyond the message (e.g. `nextReportAt`). */
  readonly body?: Record<string, unknown>;
  constructor(
    message: string,
    service: ServiceName,
    status: number,
    correlationId: string,
    body?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ServiceClientError";
    this.service = service;
    this.status = status;
    this.correlationId = correlationId;
    this.body = body;
  }
}

interface RequestOptions extends Omit<RequestInit, "body" | "headers" | "signal"> {
  body?: unknown;
  actor?: Actor;
  correlationId?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export async function requestService<T>(service: ServiceName, path: string, options: RequestOptions = {}): Promise<T> {
  const baseUrl = getServiceConfig(service).baseUrl?.replace(/\/$/, "");
  if (!baseUrl) throw new ServiceClientError(`Missing URL for service ${service}`, service, 500, options.correlationId ?? crypto.randomUUID());

  const correlationId = options.correlationId ?? crypto.randomUUID();
  const controller = new AbortController();
  // Local Next compilation and Docker Desktop can briefly contend for CPU.
  const timeoutMs = options.timeoutMs ?? (process.env.NODE_ENV === "development" ? 15000 : 3000);
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`, {
      ...options,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      headers: {
        accept: "application/json",
        ...(options.actor ? { "x-actor": signActor(options.actor) } : {}),
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...(options.headers ?? {}),
        ...(process.env.ATELIER_INTERNAL_SERVICE_TOKEN ? { "x-service-token": process.env.ATELIER_INTERNAL_SERVICE_TOKEN } : {}),
        "x-correlation-id": correlationId,
      },
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message = typeof body?.error === "string" ? body.error : `Service request failed with status ${response.status}`;
      throw new ServiceClientError(message, service, response.status, response.headers.get("x-correlation-id") ?? correlationId, body && typeof body === "object" ? body : undefined);
    }
    return body as T;
  } catch (error) {
    if (error instanceof ServiceClientError) throw error;
    const message = controller.signal.aborted
      ? `Service ${service} request timed out after ${timeoutMs}ms`
      : error instanceof Error ? error.message : "Service request failed";
    throw new ServiceClientError(message, service, 503, correlationId);
  } finally {
    clearTimeout(timeout);
  }
}
