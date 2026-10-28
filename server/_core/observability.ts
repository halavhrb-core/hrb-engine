import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export type HrbTraceContext = {
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  traceFlags: string;
  correlationId: string;
};

type RouteMetric = {
  count: number;
  errors: number;
  totalDurationMs: number;
  maxDurationMs: number;
};

const contextStorage = new AsyncLocalStorage<HrbTraceContext>();
const recentDurationsMs: number[] = [];
const routeMetrics = new Map<string, RouteMetric>();
const MAX_ROUTE_SERIES = 50;
const statusClasses: Record<string, number> = {
  "2xx": 0,
  "3xx": 0,
  "4xx": 0,
  "5xx": 0,
};
let requests = 0;
let errors = 0;
let inFlight = 0;
let totalDurationMs = 0;
let maxDurationMs = 0;
let otlpExporterStatus = {
  configured: false,
  state: "DISABLED" as "DISABLED" | "READY" | "EXPORTING" | "OK" | "ERROR",
  lastAttemptAt: null as string | null,
  lastSuccessAt: null as string | null,
  failures: 0,
};
let otlpExporterGeneration = 0;

function randomHex(bytes: number): string {
  return randomBytes(bytes).toString("hex");
}

export function parseTraceparent(value: string | undefined): {
  traceId: string;
  parentSpanId: string;
  traceFlags: string;
} | null {
  if (!value) return null;
  const match = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  const traceId = match[1].toLowerCase();
  const parentSpanId = match[2].toLowerCase();
  if (/^0+$/.test(traceId) || /^0+$/.test(parentSpanId)) return null;
  return { traceId, parentSpanId, traceFlags: match[3].toLowerCase() };
}

export function createServerTraceContext(
  traceparent?: string,
): HrbTraceContext {
  const parent = parseTraceparent(traceparent);
  return {
    traceId: parent?.traceId ?? randomHex(16),
    spanId: randomHex(8),
    parentSpanId: parent?.parentSpanId ?? null,
    traceFlags: parent?.traceFlags ?? "01",
    correlationId: randomHex(4).toUpperCase(),
  };
}

export function getCurrentTraceContext(): HrbTraceContext | undefined {
  return contextStorage.getStore();
}

export function normalizeObservabilityPath(value: string): string {
  const path = value.split("?")[0] || "/";
  const segments = path.split("/").map(segment => {
    if (!segment) return segment;
    if (
      /^\d+$/.test(segment) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        segment,
      )
    ) {
      return ":id";
    }
    const looksOpaque =
      /^[a-z0-9._~-]{24,}$/i.test(segment) &&
      (/\d/.test(segment) || /[A-Z._~]/.test(segment));
    if (
      /%[0-9a-f]{2}/i.test(segment) ||
      segment.includes("@") ||
      looksOpaque
    ) {
      return ":redacted";
    }
    return segment;
  });
  return segments.join("/").slice(0, 160);
}

export function recordCompletedRequest(input: {
  route: string;
  statusCode: number;
  durationMs: number;
}): void {
  const durationMs = Math.max(0, Math.round(input.durationMs * 100) / 100);
  const route = routeMetrics.has(input.route)
    ? input.route
    : routeMetrics.has("__other__") || routeMetrics.size >= MAX_ROUTE_SERIES - 1
      ? "__other__"
      : input.route;
  const metric = routeMetrics.get(route) ?? {
    count: 0,
    errors: 0,
    totalDurationMs: 0,
    maxDurationMs: 0,
  };

  requests += 1;
  if (input.statusCode >= 500) errors += 1;
  totalDurationMs += durationMs;
  maxDurationMs = Math.max(maxDurationMs, durationMs);
  const statusClass = `${Math.floor(input.statusCode / 100)}xx`;
  if (statusClass in statusClasses) statusClasses[statusClass] += 1;

  metric.count += 1;
  if (input.statusCode >= 500) metric.errors += 1;
  metric.totalDurationMs += durationMs;
  metric.maxDurationMs = Math.max(metric.maxDurationMs, durationMs);
  routeMetrics.set(route, metric);

  recentDurationsMs.push(durationMs);
  if (recentDurationsMs.length > 512) recentDurationsMs.shift();
}

export function getObservabilitySnapshot() {
  const sorted = [...recentDurationsMs].sort((a, b) => a - b);
  const p95Index = sorted.length
    ? Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
    : 0;
  const topRoutes = [...routeMetrics.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 10)
    .map(([route, metric]) => ({
      route,
      count: metric.count,
      errors: metric.errors,
      averageDurationMs:
        metric.count > 0
          ? Math.round((metric.totalDurationMs / metric.count) * 100) / 100
          : 0,
      maxDurationMs: metric.maxDurationMs,
    }));

  return {
    requests,
    errors,
    errorRate: requests > 0 ? Math.round((errors / requests) * 10000) / 10000 : 0,
    inFlight,
    averageDurationMs:
      requests > 0 ? Math.round((totalDurationMs / requests) * 100) / 100 : 0,
    p95DurationMs: sorted[p95Index] ?? 0,
    maxDurationMs,
    statusClasses: { ...statusClasses },
    topRoutes,
    retention: {
      latencySamples: recentDurationsMs.length,
      maximumLatencySamples: 512,
      routeSeries: routeMetrics.size,
      maximumRouteSeries: MAX_ROUTE_SERIES,
    },
    otlpExporter: { ...otlpExporterStatus },
  };
}

export function resolveOtlpMetricsUrl(endpoint?: string): string | null {
  if (!endpoint?.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new Error("OTLP_ENDPOINT_INVALID");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    !["127.0.0.1", "[::1]", "localhost"].includes(host) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("OTLP_ENDPOINT_NOT_LOOPBACK");
  }
  // Do not leave an accepted loopback name to mutable DNS or /etc/hosts
  // resolution at connection time. Numeric loopback literals preserve the
  // destination that this validator actually admitted.
  if (host === "localhost") parsed.hostname = "127.0.0.1";
  const basePath = parsed.pathname.replace(/\/+$/, "");
  parsed.pathname = basePath.endsWith("/v1/metrics")
    ? basePath
    : `${basePath}/v1/metrics`;
  return parsed.toString();
}

function otlpNumberPoint(timeUnixNano: string, value: number) {
  return { timeUnixNano, asDouble: Number.isFinite(value) ? value : 0 };
}

function otlpIntegerPoint(timeUnixNano: string, value: number) {
  return { timeUnixNano, asInt: String(Math.max(0, Math.trunc(value))) };
}

export function buildOtlpMetricsPayload(
  snapshot: ReturnType<typeof getObservabilitySnapshot>,
  timeUnixNano = (BigInt(Date.now()) * 1_000_000n).toString(),
) {
  const sum = (name: string, value: number) => ({
    name,
    unit: "{request}",
    sum: {
      aggregationTemporality: 2,
      isMonotonic: true,
      dataPoints: [otlpIntegerPoint(timeUnixNano, value)],
    },
  });
  const gauge = (name: string, unit: string, value: number) => ({
    name,
    unit,
    gauge: { dataPoints: [otlpNumberPoint(timeUnixNano, value)] },
  });
  return {
    resourceMetrics: [{
      resource: {
        attributes: [{
          key: "service.name",
          value: { stringValue: "hrb-engine" },
        }],
      },
      scopeMetrics: [{
        scope: { name: "hrb.observability", version: "1" },
        metrics: [
          sum("http.server.request.count", snapshot.requests),
          sum("http.server.error.count", snapshot.errors),
          gauge("http.server.active_requests", "{request}", snapshot.inFlight),
          gauge("http.server.request.duration.average", "ms", snapshot.averageDurationMs),
          gauge("http.server.request.duration.p95", "ms", snapshot.p95DurationMs),
          gauge("http.server.request.duration.max", "ms", snapshot.maxDurationMs),
        ],
      }],
    }],
  };
}

type OtlpFetch = (
  input: string,
  init: RequestInit,
) => Promise<{ ok: boolean; status: number }>;

export async function exportOtlpMetricsOnce(options: {
  endpoint?: string;
  fetchImpl?: OtlpFetch;
  timeoutMs?: number;
  timeUnixNano?: string;
} = {}): Promise<"DISABLED" | "EXPORTED"> {
  const target = resolveOtlpMetricsUrl(
    options.endpoint ?? process.env.HRB_OTEL_EXPORTER_OTLP_ENDPOINT,
  );
  if (!target) return "DISABLED";
  const timeoutMs = options.timeoutMs ?? 3_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10_000) {
    throw new Error("OTLP_TIMEOUT_INVALID");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await (options.fetchImpl ?? fetch)(target, {
      method: "POST",
      // A loopback collector must not turn its trusted local URL into an
      // unvalidated remote destination through an HTTP redirect.
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        buildOtlpMetricsPayload(getObservabilitySnapshot(), options.timeUnixNano),
      ),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`OTLP_EXPORT_HTTP_${response.status}`);
    return "EXPORTED";
  } finally {
    clearTimeout(timeout);
  }
}

export function startOtlpMetricsExporter(options: {
  endpoint?: string;
  intervalMs?: number;
  fetchImpl?: OtlpFetch;
} = {}): () => void {
  const endpoint =
    options.endpoint ?? process.env.HRB_OTEL_EXPORTER_OTLP_ENDPOINT;
  const target = resolveOtlpMetricsUrl(endpoint);
  if (!target) {
    otlpExporterGeneration += 1;
    otlpExporterStatus = {
      configured: false,
      state: "DISABLED",
      lastAttemptAt: null,
      lastSuccessAt: null,
      failures: 0,
    };
    return () => undefined;
  }
  const intervalMs = options.intervalMs ?? 60_000;
  if (!Number.isInteger(intervalMs) || intervalMs < 10_000 || intervalMs > 300_000) {
    throw new Error("OTLP_INTERVAL_INVALID");
  }
  const generation = ++otlpExporterGeneration;
  otlpExporterStatus = {
    configured: true,
    state: "READY",
    lastAttemptAt: null,
    lastSuccessAt: null,
    failures: 0,
  };
  let stopped = false;
  let exporting = false;
  const tick = async () => {
    if (stopped || exporting || generation !== otlpExporterGeneration) return;
    exporting = true;
    if (generation === otlpExporterGeneration) {
      otlpExporterStatus.state = "EXPORTING";
      otlpExporterStatus.lastAttemptAt = new Date().toISOString();
    }
    try {
      await exportOtlpMetricsOnce({
        endpoint: target,
        fetchImpl: options.fetchImpl,
      });
      if (!stopped && generation === otlpExporterGeneration) {
        otlpExporterStatus.state = "OK";
        otlpExporterStatus.lastSuccessAt = new Date().toISOString();
      }
    } catch {
      if (!stopped && generation === otlpExporterGeneration) {
        otlpExporterStatus.state = "ERROR";
        otlpExporterStatus.failures += 1;
        console.error(JSON.stringify({
          event: "hrb.observability.otlp_export_failed",
          failure_count: otlpExporterStatus.failures,
        }));
      }
    } finally {
      exporting = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  void tick();
  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (generation === otlpExporterGeneration) {
      otlpExporterGeneration += 1;
      otlpExporterStatus = {
        configured: false,
        state: "DISABLED",
        lastAttemptAt: null,
        lastSuccessAt: null,
        failures: 0,
      };
    }
  };
}

export function resetObservabilityForTests(): void {
  otlpExporterGeneration += 1;
  requests = 0;
  errors = 0;
  inFlight = 0;
  totalDurationMs = 0;
  maxDurationMs = 0;
  recentDurationsMs.length = 0;
  routeMetrics.clear();
  for (const key of Object.keys(statusClasses)) statusClasses[key] = 0;
  otlpExporterStatus = {
    configured: false,
    state: "DISABLED",
    lastAttemptAt: null,
    lastSuccessAt: null,
    failures: 0,
  };
}

export function hrbObservabilityMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incomingTraceparent =
    typeof req.headers.traceparent === "string"
      ? req.headers.traceparent
      : undefined;
  const trace = createServerTraceContext(incomingTraceparent);
  const startedAt = process.hrtime.bigint();
  let completed = false;

  inFlight += 1;
  res.setHeader(
    "traceparent",
    `00-${trace.traceId}-${trace.spanId}-${trace.traceFlags}`,
  );
  res.setHeader("x-correlation-id", trace.correlationId);

  const complete = () => {
    if (completed) return;
    completed = true;
    inFlight = Math.max(0, inFlight - 1);
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const route = normalizeObservabilityPath(req.originalUrl || req.path || "/");
    recordCompletedRequest({
      route,
      statusCode: res.statusCode || 500,
      durationMs,
    });
    console.info(
      JSON.stringify({
        event: "hrb.request.complete",
        trace_id: trace.traceId,
        span_id: trace.spanId,
        correlation_id: trace.correlationId,
        method: req.method,
        route,
        status_code: res.statusCode || 500,
        duration_ms: Math.round(durationMs * 100) / 100,
        outcome: (res.statusCode || 500) >= 500 ? "ERROR" : "OK",
      }),
    );
  };

  res.once("finish", complete);
  res.once("close", complete);
  contextStorage.run(trace, next);
}



