# Flexible Data Onboarding Engine — Evidence

## Scope

This change extends the canonical `hrb-engine` branch and its existing tenant, inventory, supplier, warehouse, `intake_*`, reconciliation, audit, Legal Data Admission and PostgreSQL-only surfaces. It adds no repository, branch, domain, database, import engine, tenant catalog, or stock store outside those surfaces.

| Deliverable | Evidence |
|---|---|
| Three entry modes | `CREATE_FROM_ZERO`, `GUIDED_STOCK_FILL`, and `SMART_MIGRATION_LAYER` are enum values in `server/flexibleOnboarding/contracts.ts` and are initiated by one `flexibleOnboarding.start` route. |
| Same canonical path | Each mode creates a tenant-bound `flexible_onboarding_runs` row and existing `intake_batches`/`intake_staging_records` evidence, then uses a restricted writer. |
| Shared sector identity | `0042` adds global automotive-parts and grocery identity references only; local quantity, costs, selling prices, supplier, warehouse and transaction evidence remain tenant-local. |
| Conservative matching | The matcher reports `EXACT_MATCH`, `HIGH_CONFIDENCE`, `REVIEW_REQUIRED`, or `NO_MATCH`; ambiguous candidates never auto-merge. |
| Migration pass | One-time passes are hashed, tenant-bound, short-lived, status/revocation capable, upload-only and audited. They are not remote-desktop, inbound-port, shell, browser-session or download credentials. |
| Large-file boundary | PostgreSQL stores metadata, hashes, manifest state, chunk checkpoints and references only. The existing object-storage abstraction issues tenant-prefixed upload references and fails closed if storage is unconfigured. |
| Safe writes | The route is admission/RBAC guarded. It permits only local catalog bindings, inventory/spare-part/grocery opening records, warehouse references, suppliers and price/cost fields. Accounting journals/payments are absent and remain fail-closed. |
| Reversibility | Pre-apply rollback changes lifecycle state and records an audit event without deletion. Applied-record reversal is intentionally blocked pending receipt review, to avoid deleting pre-existing tenant data. |

## Validation

| Gate | Result |
|---|---|
| TypeScript | PASS |
| Targeted flexible-onboarding contract tests | PASS — 6/6 |
| Full Vitest suite | PASS — 547 passed; 83 explicit DB skips; 0 failures |
| Production build | PASS |
| PostgreSQL-only static contract | PASS — 0 violations |
| `git diff --check` | PASS |

The sandbox does not contain `@electric-sql/pglite`, and no disposable PostgreSQL `DATABASE_URL` was configured for this round. Therefore, no native PostgreSQL `0042` UP/VERIFY/DOWN execution is claimed. Existing source/contract validation passes; a disposable PostgreSQL migration gate remains required before any real-data admission.

## Data and environment boundary

`REAL_DATA_WRITES=0`. The work did not use production, HRB705, SSH, `hrbctl`, a browser session, object storage, source-system credentials, external connectors or real business data. Test data is synthetic only. UI text does not assert a connected source, successful upload, imported data, generated balance or readiness without server evidence.
