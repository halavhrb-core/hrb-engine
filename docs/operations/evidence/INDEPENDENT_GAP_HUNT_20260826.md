# HRB Independent Closure & Gap Hunt — Evidence

## Scope and environment

This is an independent source and local-runtime review of the canonical repository `halavhrb-core/hrb-engine`, branch `hrb-phase3-orchestration`, starting at `1e80cc8da718ff9041bc44c009de95d2e6b553d7`. It did not use production, HRB705, SSH, NewPoint, DNS, main, force push, a parallel branch/repository/database, external connector, real customer data or real-data write.

The browser default environment opened the local Vite/Node application at `http://localhost:3000`. The landing screen, public agent selection, trial CTA, account-type selection, registration validation/progress and blocked verified-registration state were inspected with synthetic values only. The app returned an explicit message that verified registration requires the approved identity channel, instead of creating an account or inventing success. Protected `/onboarding/data` and `/sectors/retail` routes redirected to the entry experience when unauthenticated.

## Independent findings and repairs

| Finding | Evidence | Repair |
|---|---|---|
| Migration `0043` declared composite foreign keys whose referenced `(tenant_id, connection_id)` and `(tenant_id, handoff_id)` tuples were not guaranteed unique. Native PostgreSQL would reject these FKs even though source/static tests passed. | `source_mirror_connections` and `owner_source_handoffs` only had UUID primary keys before the repair. | Added `source_mirror_connections_tenant_connection_uq` before the source handoff FK and `owner_source_handoffs_tenant_handoff_uq` before the handoff-event FK. Extended the static gate and contract test. |
| Brand identity workflow mutated the canonical branch from every push, creating an automated extra commit that could race the canonical verification/deployment cycle. | Workflow had `contents: write`, `--write`, `git commit`, and `git push`. | Converted it to read-only verification with `AUTO_COMMIT=DISABLED`; failed branding now surfaces as a gate rather than an unreviewed branch mutation. |

No customer-facing critical page, required button, owner smart read link, tenant guard, or routed source handoff was found disconnected in the inspected scope. `ComponentShowcase` contains demo text but is not registered in the application route table and is not part of a production-critical journey.

## UI observations

The Arabic RTL landing screen rendered in the default desktop viewport. The user can see "ابدأ التجربة المجانية", choose company vs individual, and obtain immediate completion/field feedback. Public sector-agent buttons change the visible agent explanation; the supermarket selection changed the explanation from spare-parts content to supermarket content. The generic sector button correctly led to protected retail entry rather than exposing a data screen.

The no-data trial button returns the visitor to the public exploration surface. This is an intentional non-data experience, but it does not create an authenticated tenant journey. Therefore an owner can explore without an engineer, while **verified owner onboarding remains dependent on the approved identity channel**.

Mobile visual rendering is **UNPROVEN**: the available browser viewport was desktop-sized and did not expose a viewport-emulation control. The responsive source is present, but no mobile visual PASS is claimed.

## Journey and failure evidence

- Sector fixture, spare-parts connector/export, flexible-onboarding, tenant-isolation, inventory-isolation and security tests: 61 passed, 20 explicit DB skips, 0 failures.
- Smart-read/onboarding/flexible targeted contracts after the repair: 19 passed, 0 failures.
- Full suite: 551 passed, 83 explicit DB skips, 0 failures.
- Source contract tests cover review-before-apply, resumption ordering, idempotent duplicate handling, source ownership and rollback ownership. Native DB journey tests remain skipped because this sandbox has no disposable `DATABASE_URL`.

## Automation

Existing push-triggered CI, PostgreSQL-contract gating, migration UP/VERIFY/DOWN workflow, security/tenant CI and execution pulse remain canonical. The brand identity workflow is now a non-writing gate. No second automation system, schedule, or polling service was added.

## Native PostgreSQL verification

A local **PostgreSQL 16.15** database was installed and used only as a disposable synthetic test environment. The canonical provisioner applied the full PostgreSQL schema, including `0042_flexible_data_onboarding` and `0043_owner_smart_read_layer`, producing 138 public tables.

| Native evidence | Result |
|---|---|
| `0042` tables | `flexible_onboarding_runs`, `one_time_migration_passes`, and `migration_manifests` exist. |
| `0043` tables | `owner_source_handoffs` and `owner_source_handoff_events` exist. |
| Composite FK repair | Both tenant-qualified unique indexes exist; all three `0043` foreign keys were accepted natively. |
| Owner handoff transitions | 3 native tests passed: tenant-qualified target indexes, one-time/consumed transition, and cross-tenant event rejection. |
| Flexible migration journey | 2 native tests passed: resumable ordered chunks, duplicate chunk rejection, cross-tenant pass rejection, reconciliation record, scoped rollback and tenant invisibility. |
| Existing native suite | 32 tests passed across owner, onboarding, finance, ingestion, inventory, sector and tenant-context database suites. |
| Volume journey | 25,000 synthetic records completed through staged acceptance, approval, reconciliation and scoped rollback: 10,000 spare parts, 10,000 grocery, 5,000 logistics. |
| Full test suite with `DATABASE_URL` | 103 files / 639 tests passed, 0 skipped, 0 failed. |
| DOWN | The disposable `hrb_test` database and `hrb` role were dropped and verified absent after the tests. |

New native test files are `server/owner-smart-read.db.test.ts` and `server/flexible-onboarding.db.test.ts`. They use generated test-only tenants, users, hashes and source labels, and clean all rows before teardown.

## Remaining true blockers

1. GitHub credentials in this environment are invalid, so the completed local commits and new native tests cannot be pushed or added to PR #7 yet.
2. The approved identity channel is not configured locally; verified owner registration is accurately blocked.
3. No provider-specific external connector is configured, so owner smart read correctly reports `CONNECTOR_NOT_CONFIGURED` and no NewPoint or owner data was read.
4. A mobile viewport-emulation capability was not available in the default browser; mobile visual validation is unproven, not passed.

`REAL_DATA_WRITES=0` and `NEWPOINT_REAL_READS=0`.
