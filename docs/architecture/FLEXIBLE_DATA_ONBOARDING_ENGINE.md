# Flexible Data Onboarding Engine

## Scope and invariant

The engine operates only in the canonical `hrb-engine` tenant, catalog, inventory, supplier, purchasing, sales, accounting-boundary, audit, reconciliation, and canonical-write surfaces. `CREATE_FROM_ZERO`, `GUIDED_STOCK_FILL`, and `SMART_MIGRATION_LAYER` create an intake batch and staged records in the existing `intake_*` core. There is no mode-specific store, catalog, schema, workflow, import engine, repository, database, or domain.

> A mode is a user-experience choice. It is never a tenant, data boundary, or writer boundary.

## Three modes

| Mode | User-facing start | Canonical path |
|---|---|---|
| `CREATE_FROM_ZERO` | Sector, branch/warehouse/POS options and a minimal catalog seed request | Sector-template proposal → intake batch → staged rows → validation/review → allowed writer |
| `GUIDED_STOCK_FILL` | Barcode/part number/product search, paste or file-row entry | Find/match global identity → tenant commercial row → nonnegative balance/price/supplier data → staged rows → review/writer |
| `SMART_MIGRATION_LAYER` | One-time migration pass and manifest/chunk receipt | Tenant-bound upload-only pass → object reference + SHA-256 manifest → checkpointed chunks → existing intake staging/mapping/dry-run/reconciliation → allowed writer |

All writes use server-derived `tenantId`, Legal Data Admission, tenant RBAC, PostgreSQL transactions, `intake_audit_log`, idempotency keys, and no hard deletion. Accounting journals/payments remain fail-closed.

## Global identity vs tenant commercial data

Two global, non-commercial reference tables hold normalized automotive-parts and grocery-product identity attributes. They never hold quantity, cost, sale price, supplier, warehouse/bin, discount, transaction, or tenant reference.

Tenant-only bindings reference one global identity and one local canonical item. They keep commercial properties inside existing tenant tables (`spare_parts`, `grocery_items`, `inventory_items`, `suppliers`, `warehouses`) and add only binding and provenance metadata. Every local lookup predicates by tenant; no global identity query exposes another tenant's commercial information.

Matching is deterministic and conservative:

| Result | Meaning |
|---|---|
| `EXACT_MATCH` | Same normalized primary identifier or barcode/GTIN |
| `HIGH_CONFIDENCE` | Strong normalized secondary identifier combination |
| `REVIEW_REQUIRED` | More than one plausible record or incomplete identity |
| `NO_MATCH` | No qualifying global identity |

Ambiguous candidates never auto-merge or write.

## Migration Pass and large-data boundary

A pass is tenant-bound, single-use/revocable, hashed at rest, short-lived, upload-only, scoped to a mode and sector, and audited. It is not a remote-desktop credential, shell credential, inbound-port grant, browser session, or download capability. The server stores metadata, manifest hashes, checkpoint state, object references, and receipts only. Object bytes stay behind the existing tenant-prefixed storage abstraction and fail closed when storage is not configured.

Chunks are bounded, ordinal, hashed, idempotent, and resumable from the last accepted ordinal. Replays with the same hash return their prior receipt; a different hash at the same ordinal quarantines the session. Backpressure is represented by an explicit per-chunk limit. This supports large sources without loading an archive into PostgreSQL.

## Allowed canonical writers

Only these entity types are promoted from the flexible pipeline in this round: global identity binding, tenant item binding, tenant warehouse/bin reference, tenant supplier, price/cost, and nonnegative opening inventory balance. A writer first creates/finds a tenant-local canonical row, records `intake_canonical_writes`, and writes an audit receipt inside one PostgreSQL transaction. On rollback it reverses only rows created by the batch or the batch-owned opening movement; it never deletes pre-existing tenant rows. Accounting journals, payments, and production financial imports remain closed.

## Truthful UX

The first screen asks only: **How do you want to start?** It exposes the three modes, a resumable progress/exception card, and progressive fields after a mode is selected. It does not expose internal staging, canonical-writer, connector, storage, migration-pass, or transport terminology. It never reports upload, connector, import, match, or readiness success until server evidence exists.

## Test boundary

Tests use synthetic records only. The integration gate must cover tenant isolation, repeated idempotent requests, invalid/negative quantities, barcode conflict, conflict-aware match result, resumable chunks, reconciliation and batch-owned rollback. Production, real storage objects, connectors, external source credentials, and real data remain excluded.
