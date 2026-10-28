import { beforeEach, describe, expect, it } from "vitest";
import { createServer } from "node:http";
import {
  buildOtlpMetricsPayload,
  createServerTraceContext,
  exportOtlpMetricsOnce,
  getObservabilitySnapshot,
  normalizeObservabilityPath,
  parseTraceparent,
  recordCompletedRequest,
  resolveOtlpMetricsUrl,
  resetObservabilityForTests,
  startOtlpMetricsExporter,
} from "./observability";

describe("HRB observability", () => {
  beforeEach(() => resetObservabilityForTests());

  it("continues a valid W3C trace without trusting its parent span as the server span", () => {
    const incoming =
      "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    expect(parseTraceparent(incoming)).toEqual({
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
      parentSpanId: "00f067aa0ba902b7",
      traceFlags: "01",
    });
    const current = createServerTraceContext(incoming);
    expect(current.traceId).toBe("4bf92f3577b34da6a3ce929d0e0e4736");
    expect(current.parentSpanId).toBe("00f067aa0ba902b7");
    expect(current.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(current.spanId).not.toBe(current.parentSpanId);
  });

  it("rejects malformed and all-zero trace identifiers", () => {
    expect(parseTraceparent("not-a-trace")).toBeNull();
    expect(
      parseTraceparent(
        "00-00000000000000000000000000000000-00f067aa0ba902b7-01",
      ),
    ).toBeNull();
    expect(
      parseTraceparent(
        "00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01",
      ),
    ).toBeNull();
  });

  it("removes query data and collapses numeric and UUID path identifiers", () => {
    expect(
      normalizeObservabilityPath(
        "/api/orders/123/550e8400-e29b-41d4-a716-446655440000?token=secret",
      ),
    ).toBe("/api/orders/:id/:id");
  });

  it("redacts encoded identities and opaque credentials from path metrics", () => {
    expect(
      normalizeObservabilityPath(
        "/api/recovery/eyJhbGciOiJIUzI1NiJ9.sensitive.signature",
      ),
    ).toBe("/api/recovery/:redacted");
    expect(
      normalizeObservabilityPath("/api/users/alice%40example.com"),
    ).toBe("/api/users/:redacted");
    expect(
      normalizeObservabilityPath("/api/users/alice@example.com"),
    ).toBe("/api/users/:redacted");
  });

  it("records bounded latency, status and error metrics", () => {
    recordCompletedRequest({ route: "/api/orders/:id", statusCode: 200, durationMs: 10 });
    recordCompletedRequest({ route: "/api/orders/:id", statusCode: 503, durationMs: 30 });
    const snapshot = getObservabilitySnapshot();
    expect(snapshot).toMatchObject({
      requests: 2,
      errors: 1,
      errorRate: 0.5,
      averageDurationMs: 20,
      p95DurationMs: 30,
      maxDurationMs: 30,
      statusClasses: { "2xx": 1, "3xx": 0, "4xx": 0, "5xx": 1 },
    });
    expect(snapshot.topRoutes[0]).toMatchObject({
      route: "/api/orders/:id",
      count: 2,
      errors: 1,
      averageDurationMs: 20,
    });
  });

  it("reserves overflow inside the declared route-series maximum", () => {
    for (let index = 0; index < 61; index += 1) {
      recordCompletedRequest({
        route: `/api/route-${index}`,
        statusCode: 200,
        durationMs: 1,
      });
    }
    const snapshot = getObservabilitySnapshot();
    expect(snapshot.retention).toMatchObject({
      routeSeries: 50,
      maximumRouteSeries: 50,
    });
    expect(snapshot.topRoutes[0]).toMatchObject({
      route: "__other__",
      count: 12,
    });
  });

  it("permits only a loopback OTLP metrics collector", () => {
    expect(resolveOtlpMetricsUrl(undefined)).toBeNull();
    expect(resolveOtlpMetricsUrl("http://127.0.0.1:4318")).toBe(
      "http://127.0.0.1:4318/v1/metrics",
    );
    expect(resolveOtlpMetricsUrl("http://localhost:4318/v1/metrics")).toBe(
      "http://127.0.0.1:4318/v1/metrics",
    );
    expect(resolveOtlpMetricsUrl("http://[::1]:4318")).toBe(
      "http://[::1]:4318/v1/metrics",
    );
    expect(() => resolveOtlpMetricsUrl("https://collector.example.com")).toThrow(
      "OTLP_ENDPOINT_NOT_LOOPBACK",
    );
    expect(() => resolveOtlpMetricsUrl("http://user:pass@127.0.0.1:4318")).toThrow(
      "OTLP_ENDPOINT_NOT_LOOPBACK",
    );
  });

  it("pins localhost to a numeric loopback address before transport", async () => {
    const calls: string[] = [];
    await exportOtlpMetricsOnce({
      endpoint: "http://localhost:4318",
      fetchImpl: async input => {
        calls.push(input);
        return { ok: true, status: 200 };
      },
    });
    expect(calls).toEqual(["http://127.0.0.1:4318/v1/metrics"]);
  });

  it("builds aggregate OTLP JSON without routes or tenant data", () => {
    recordCompletedRequest({ route: "/api/orders/:id", statusCode: 503, durationMs: 30 });
    const payload = buildOtlpMetricsPayload(
      getObservabilitySnapshot(),
      "1770000000000000000",
    );
    const serialized = JSON.stringify(payload);
    expect(serialized).toContain("http.server.request.count");
    expect(serialized).toContain("1770000000000000000");
    expect(serialized).not.toContain("/api/orders");
    expect(serialized).not.toContain("tenant");
  });

  it("exports once with a bounded OTLP HTTP request", async () => {
    recordCompletedRequest({ route: "/api/orders/:id", statusCode: 200, durationMs: 10 });
    const calls: Array<{ input: string; init: RequestInit }> = [];
    const result = await exportOtlpMetricsOnce({
      endpoint: "http://127.0.0.1:4318",
      timeUnixNano: "1770000000000000000",
      fetchImpl: async (input, init) => {
        calls.push({ input, init });
        return { ok: true, status: 200 };
      },
    });
    expect(result).toBe("EXPORTED");
    expect(calls).toHaveLength(1);
    expect(calls[0].input).toBe("http://127.0.0.1:4318/v1/metrics");
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.redirect).toBe("error");
    expect(calls[0].init.headers).toEqual({ "content-type": "application/json" });
  });

  it("does not follow a loopback collector redirect", async () => {
    const paths: string[] = [];
    const server = createServer((req, res) => {
      paths.push(req.url ?? "");
      if (req.url === "/v1/metrics") {
        res.statusCode = 307;
        res.setHeader("location", "/outside");
        res.end();
        return;
      }
      res.statusCode = 200;
      res.end("accepted");
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("TEST_LISTENER_INVALID");
      await expect(
        exportOtlpMetricsOnce({
          endpoint: `http://127.0.0.1:${address.port}`,
          timeoutMs: 1_000,
        }),
      ).rejects.toThrow();
      expect(paths).toEqual(["/v1/metrics"]);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close(error => error ? reject(error) : resolve()),
      );
    }
  });

  it("fails closed on collector rejection and invalid timeout", async () => {
    await expect(
      exportOtlpMetricsOnce({
        endpoint: "http://127.0.0.1:4318",
        fetchImpl: async () => ({ ok: false, status: 503 }),
      }),
    ).rejects.toThrow("OTLP_EXPORT_HTTP_503");
    await expect(
      exportOtlpMetricsOnce({
        endpoint: "http://127.0.0.1:4318",
        timeoutMs: 0,
        fetchImpl: async () => ({ ok: true, status: 200 }),
      }),
    ).rejects.toThrow("OTLP_TIMEOUT_INVALID");
  });

  it("does not let a replaced exporter overwrite the active exporter status", async () => {
    let settleOld: ((response: { ok: boolean; status: number }) => void) | undefined;
    let oldStartedResolve: (() => void) | undefined;
    const oldStarted = new Promise<void>(resolve => { oldStartedResolve = resolve; });
    const stopOld = startOtlpMetricsExporter({
      endpoint: "http://127.0.0.1:4318",
      intervalMs: 10_000,
      fetchImpl: async () => {
        oldStartedResolve?.();
        return await new Promise(resolve => { settleOld = resolve; });
      },
    });
    await oldStarted;

    const stopCurrent = startOtlpMetricsExporter({
      endpoint: "http://127.0.0.1:4319",
      intervalMs: 10_000,
      fetchImpl: async () => ({ ok: true, status: 200 }),
    });
    await new Promise(resolve => setImmediate(resolve));
    expect(getObservabilitySnapshot().otlpExporter).toMatchObject({
      state: "OK",
      failures: 0,
    });

    settleOld?.({ ok: false, status: 503 });
    await new Promise(resolve => setImmediate(resolve));
    expect(getObservabilitySnapshot().otlpExporter).toMatchObject({
      state: "OK",
      failures: 0,
    });
    stopOld();
    stopCurrent();
  });
});



