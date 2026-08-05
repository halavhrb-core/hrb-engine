# HRB ENGINE — Platform Readiness Report

Generated: 2026-08-05T16:27:27.278Z
Canonical code SHA: `d35053288ef56ccec727d21ec595e9ad7af7bbdb`

## Executive result

HRB ENGINE now runs the canonical backend and PostgreSQL on HRB705. The public URL, frontend, backend, database, and eight audited core APIs are live. The canonical database has 42 public tables, no missing required target tables, and zero fake rows in the key business tables. Commercial launch is **not yet approved** because several functional and non-functional gates remain.

**Evidence-weighted overall readiness: 64/100.** This replaces the previous unsupported 86% figure.

## Weighted readiness score

| Gate | Weight | Earned | Evidence |
|---|---:|---:|---|
| Runtime and controlled delivery | 15 | 15 | Canonical backend active; frontend/backend/public HTTP 200; rollback reference recorded |
| PostgreSQL and canonical schema | 15 | 15 | PostgreSQL 15.18; 42 public tables; 38/38 target tables; migration audit evidence |
| Core public APIs | 10 | 10 | Eight audited APIs return HTTP 200 with no SQL/secret leak |
| Error handling and response security | 8 | 6 | Arabic correlation IDs; SQL/stack hidden; broader security testing remains |
| Identity, tenants, RBAC and isolation | 8 | 3 | Identity/tenant schema exists; hardcoded tenant IDs and negative tests remain |
| Business modules end to end | 12 | 6 | Broad UI/schema coverage; most workflows lack real-data E2E acceptance |
| AI, integrations and API keys | 8 | 2 | Tables and routers exist; real health and secret lifecycle incomplete |
| Voice, media and translation | 7 | 2 | UI and persistence schema exist; canonical independent runtime incomplete |
| OAuth and external integrations | 5 | 1 | Microsoft assets exist; live E2E not verified |
| Observability and messaging | 4 | 2 | HTTP/DB monitored; NATS unhealthy and legacy runtime remains |
| CI, load, recovery and mobile quality | 8 | 2 | Local gate passes; Actions, load, restore, security and mobile E2E incomplete |
| **Total** | **100** | **64** | Evidence as of this report |

## Live runtime and data evidence

- `hrb-platform`: active.
- `hrb-frontend`: active.
- `hrb-ui-lab`: activating; legacy candidate, not canonical source of truth.
- PostgreSQL: running and healthy.
- NATS: running but unhealthy.
- Local frontend, local backend, and public URL: HTTP 200.
- Production backend SHA: `d35053288ef56ccec727d21ec595e9ad7af7bbdb`.
- Public database tables: 42.
- Migration audit rows: 1.
- Key business data rows: 0. This is an empty real production state, not seeded or fake data.

## Audited public APIs

| API | Result |
|---|---|
| `dashboard.stats` | HTTP 200, no leak |
| `shipments.list` | HTTP 200, no leak |
| `vehicles.list` | HTTP 200, no leak |
| `customers.list` | HTTP 200, no leak |
| `employees.list` | HTTP 200, no leak |
| `spareParts.list` | HTTP 200, no leak |
| `invoices.list` | HTTP 200, no leak |
| `trips.list` | HTTP 200, no leak |

## Source inventory

- UI pages: 136.
- Server routers: 15.
- SQL migrations: 7.
- Test files: 4.

| Area | UI pages found | Engineering status |
|---|---:|---|
| Accounting | 13 | PARTIAL — screens/schema exist; full posting, tax, period close, audit and acceptance are incomplete |
| Administration | 6 | PARTIAL — owner/admin screens exist; authenticated action E2E remains |
| CRM | 4 | PARTIAL — UI exists; complete lead/customer/sales lifecycle E2E is not proven |
| Documents | 4 | PARTIAL — UI exists; upload, approval, retention and audit E2E remain |
| HR | 9 | PARTIAL — employee/leave/attendance schema and UI exist; document and workflow E2E remain |
| Inventory | 6 | PARTIAL — warehouse/item/movement schema and UI exist; transactions and controls need E2E |
| Locations | 6 | PARTIAL — screens exist; maps, geofences, telemetry and provider independence need verification |
| Logistics | 9 | VERIFYING — core read APIs pass; booking, dispatch, proof, tracking and exception E2E remain |
| Mobile | 2 | PARTIAL — mobile pages exist; device/PWA/offline/push E2E not complete |
| Monitoring | 4 | PARTIAL — monitor exists; NATS unhealthy and alert/incident flow incomplete |
| Owner | 4 | VERIFYING — owner pages exist; authenticated control actions need E2E |
| Projects | 8 | PARTIAL — schema/UI exist; budget/task/approval lifecycle E2E remains |
| Retail | 5 | PARTIAL — UI exists; inventory/sales/payment integration not proven |
| Sector assistants | 14 | PARTIAL — routing UI exists; real provider health and responses not proven |
| Settings | 6 | PARTIAL — screens exist; secure configuration lifecycle needs verification |
| Warehouse | 5 | PARTIAL — screens exist; operational scans, movement, sensors and audit E2E remain |

## Service-by-service readiness

| Domain | Status | Proven now | Remaining gate |
|---|---|---|---|
| Core/runtime | COMPLETED | Canonical backend, controlled deployment, rollback, HTTP 200 | Keep parity checks automated |
| PostgreSQL/data schema | COMPLETED | PostgreSQL-only runtime, 42 tables, migration evidence | Reconcile Drizzle schema metadata with all 0004 tables |
| Authentication/Microsoft | PARTIAL | OAuth schema/router/policy test exist | Real callback/login/logout/audit/failure E2E |
| Tenants/RBAC/isolation | PARTIAL | Tenant and audit foundation exists | Remove hardcoded tenant 1; authenticated tenant context; cross-tenant tests |
| Accounting/finance | PARTIAL | 13 pages, accounting tables/router | Parameterized safe queries, double-entry acceptance, period close, tax/ZATCA E2E |
| Billing/subscriptions | PARTIAL | Owner/settings surfaces and core invoice API exist | Plans, entitlements, usage billing, payment and renewal E2E |
| Logistics/fleet | VERIFYING | Shipment/vehicle/trip APIs pass | Create/update workflows, dispatch, tracking, proof, incidents, maintenance and pilot data |
| Warehouses/inventory | PARTIAL | Tables and pages exist | Transaction integrity, scans, sensors, approvals, costing and E2E |
| HR/payroll | PARTIAL | Employee/leave/attendance foundation | Identity documents, payroll, approvals, localization and E2E |
| CRM/sales/purchases | PARTIAL | Pages and customer API exist | Full quotation/order/purchase/vendor/payment workflows |
| Projects/contracts | PARTIAL | Projects/tasks schema and pages exist | Contracts, subscriptions, approvals, budget controls and audit |
| Documents/approvals | PARTIAL | Document pages and media schema exist | Independent storage, malware validation, retention, signatures and approval E2E |
| AI/model routing | BLOCKED | Routers/tables/UI exist | Remove MySQL SQL, real provider requests, seven-state health, budgets and fallbacks |
| API keys/integrations | PARTIAL | Tables and UI exist | Encrypted secret storage, last-four display, rotation, scopes, audit and real tests |
| Voice/files/images/translation | PARTIAL | Recorder/uploader and persistence tables exist | Remove Forge/Manus dependency; persist/retrieve/replay/transcribe/translate E2E |
| Maps/IoT/telemetry | PARTIAL | Location/map code exists | Provider configuration, sensors, live telemetry, anomaly and geofence E2E |
| Monitoring/NATS | BLOCKED | DB/HTTP monitoring works | Restore NATS health, DLQ/event verification, alerts and incident runbooks |
| PWA/mobile | PARTIAL | Mobile pages exist | Install/offline/push/device permissions/performance tests |
| Security/compliance | PARTIAL | Safe client errors, audit tables, PostgreSQL | RBAC/isolation, secrets, dependency/security scanning, PDPL evidence and penetration tests |
| Backup/restore | PARTIAL | Schema snapshot and rollback release exist | Automated encrypted backup, retention, restore drill and RPO/RTO evidence |
| CI/testing/load | BLOCKED | TypeScript/build/focused test and 8 API smoke pass | Actions startup, broader tests, load/security/recovery/mobile E2E |
| Commercial launch | BLOCKED | Stable foundation and broad UI inventory | Close all P0/P1 gates; pilot acceptance; support/billing/legal/operations readiness |

## Confirmed technical debt

- `server/routers/aiProviders.ts`: MySQL `DATE_SUB` and `CONCAT` remain.
- `server/routers/aiProviders.ts`, `server/routers/integrations.ts`, and `server/routers.ts`: hardcoded tenant values remain.
- Five files still refer to `manus-storage`.
- Nine files still depend on `BUILT_IN_FORGE` capabilities.
- Historical MySQL migrations remain in the repository and are `CANDIDATE_REMOVAL`; they must never execute on the canonical database.
- `hrb-ui-lab` and many historical release worktrees require retention classification before cleanup.
- NATS is unhealthy.
- GitHub Actions starts with `startup_failure`.
- Only four test files exist.

## Prioritized remaining execution

### P0 — blocks correctness/security
1. Replace AI MySQL SQL and hardcoded tenant values.
2. Implement encrypted API-key lifecycle and real provider health.
3. Complete tenant isolation/RBAC and negative tests.
4. Replace Forge/Manus media dependency with canonical HRB storage and persistence.
5. Restore NATS health and verify event/DLQ flow.

### P1 — blocks product acceptance
1. Microsoft OAuth E2E.
2. Accounting, tax/ZATCA, billing/subscriptions and approval E2E.
3. Logistics booking/dispatch/tracking/proof/incident/maintenance E2E.
4. HR, warehouse, inventory, CRM, projects, contracts and documents E2E.
5. Maps/IoT/sensor/telemetry and anomaly workflows.

### P2 — blocks commercial launch
1. Resolve GitHub Actions startup and expand automated tests.
2. Load, pressure, security, mobile, offline and recovery testing.
3. Encrypted backup/restore drill with RPO/RTO evidence.
4. Support, monitoring, incident response, subscriptions, pricing, legal and pilot acceptance.

## Candidate removal — no deletion performed

- Legacy MySQL migration files.
- `hrb-ui-lab` legacy runtime after dependency proof.
- Historical release/fix/unification worktrees after retention and rollback policy.
- Any unused Forge/Manus adapter only after canonical replacement and dependency proof.

## Evidence links

- Canonical reconciliation commit: https://github.com/halavhrb-core/hrb-engine/commit/44c057b2015298b97b2201017030310a61467f4d
- API alignment commit: https://github.com/halavhrb-core/hrb-engine/commit/d35053288ef56ccec727d21ec595e9ad7af7bbdb
- Reconciliation evidence: https://github.com/halavhrb-core/hrb-engine/pull/7#issuecomment-5194279129
- Final readiness matrix: https://github.com/halavhrb-core/hrb-engine/pull/7#issuecomment-5194365290
- Eight-API verification: https://github.com/halavhrb-core/hrb-engine/pull/7#issuecomment-5194404560
