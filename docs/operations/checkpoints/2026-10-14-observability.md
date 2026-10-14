# HRB task 22 — action-path observability

- Scheduled task 3 was displaced to complete an expired task-22 lease after ten intervening SEO commits were proven disjoint.
- Candidate: `2a829aca28be96ea54293d58761fbd0240be6a7a`
- Result: **PASS for source and exact-SHA CI; BLOCKED for OTLP export, live dashboard acceptance and deployment.**

The server now continues valid W3C `traceparent` values, creates a server span and correlation response header, keeps the context through AsyncLocalStorage, emits one structured completion log, and aggregates bounded request/error/latency metrics. Query strings are removed, numeric/UUID path segments collapse to `:id`, and no tenant, user, request body, header or secret enters the metric set.

The existing platform-owner `controlPlaneStatus` now returns request totals, error rate, average/P95/max latency, bounded route summaries, uptime and memory beside its existing 30-day AI request/token/cost aggregates.

Focused contracts: 4 PASS. Exact-SHA Canonical, Security/Tenant, Security, Playwright, Execution Pulse and Brand workflows all PASS.

No package was upgraded. The repository has no runtime OpenTelemetry or Prometheus client. Upstream exposes a stable 2.12.0 SDK line and an experimental 0.223.0 line; a full SDK/exporter was deferred because task 3 has not established the server resource budget or collector/retention target.

The permitted read-only n8n probe failed once with -32603. No workflow was read or run. No production deployment occurred; LIVE_SHA remains unverified.
