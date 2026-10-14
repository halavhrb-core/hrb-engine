import { beforeEach, describe, expect, it } from "vitest";
import {
  createServerTraceContext,
  getObservabilitySnapshot,
  normalizeObservabilityPath,
  parseTraceparent,
  recordCompletedRequest,
  resetObservabilityForTests,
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
});
