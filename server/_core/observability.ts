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
  const path = (value.split("?")[0] || "/")
    .replace(
      /\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?=\/|$)/gi,
      "/:id",
    )
    .replace(/\/\d+(?=\/|$)/g, "/:id");
  return path.slice(0, 160);
}

export function recordCompletedRequest(input: {
  route: string;
  statusCode: number;
  durationMs: number;
}): void {
  const durationMs = Math.max(0, Math.round(input.durationMs * 100) / 100);
  const route =
    routeMetrics.has(input.route) || routeMetrics.size < 50
      ? input.route
      : "__other__";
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
      maximumRouteSeries: 50,
    },
  };
}

export function resetObservabilityForTests(): void {
  requests = 0;
  errors = 0;
  inFlight = 0;
  totalDurationMs = 0;
  maxDurationMs = 0;
  recentDurationsMs.length = 0;
  routeMetrics.clear();
  for (const key of Object.keys(statusClasses)) statusClasses[key] = 0;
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
