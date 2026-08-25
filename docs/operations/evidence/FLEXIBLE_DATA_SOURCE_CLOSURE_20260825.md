# Flexible Data Onboarding — Source Closure Evidence

## Scope

This closure review was performed on the canonical `halavhrb-core/hrb-engine` repository and `hrb-phase3-orchestration` branch. It reviewed the latest branch history after the Flexible Data Onboarding implementation, the relevant task ledger/evidence, migration `0042`, the flexible writer, the shared Ingestion Core writer/reconciliation/rollback path, `/onboarding/data`, `/setup/template`, route RBAC, and PostgreSQL-only boundaries.

No production service, HRB705, SSH, `hrbctl`, external source, NewPoint system, browser session, object storage, customer credential, real data, financial operation, MySQL runtime, domain, database, branch, repository, force push, `main`, or final deletion was used.

## Verified source repairs

| Finding | Repair | Result |
|---|---|---|
| The flexible input route was only directly addressable, not linked from Settings. | Added the guarded **إدخال أو نقل البيانات** action in the existing Settings activation card. | The route is now reachable from the canonical setup UX and remains under `settings` RBAC. |
| A second `stageRows` request could reuse record ordinals starting at 1. | Derived the next ordinal from the persisted batch maximum under row lock and persisted the cumulative checkpoint. | Resume preserves ordered evidence and avoids a unique-ordinal collision. |
| `applyRun` allowed any non-applied run state. | Required `REVIEW_REQUIRED` before apply. | A draft cannot write canonical records without the staging/review transition. |
| Item writers used `ON CONFLICT DO UPDATE`, which could label an existing local row as a new batch-owned write. | Changed spare-parts, grocery, and generic inventory writers to `DO NOTHING` plus tenant-scoped lookup; only newly inserted rows get canonical-write receipts and `WRITTEN`, while existing rows are marked `ACCEPTED`. | Duplicate handling is idempotent and rollback ownership is no longer assigned to an existing item. |

The writer remains intentionally bounded: it creates/observes tenant-local inventory, spare-parts, grocery, supplier, warehouse, price/cost and binding evidence only. It does not create financial journals or payments. The batch remains on existing `intake_*`, audit, reconciliation, and canonical-write evidence; no parallel import engine exists.

## 0042 static review

`drizzle/0042_flexible_data_onboarding.sql` is additive and transaction-bracketed. It has tenant-bound foreign keys for runs, passes, manifests and chunks; composite tenant/pass, tenant/run and tenant/manifest relationships; tenant-local active binding uniqueness; token/manifest/chunk hashes; explicit limits; `ON DELETE RESTRICT`; no drop/truncate statement; and no MySQL syntax or runtime path.

Native PostgreSQL migration execution remains unclaimed. The sandbox has no disposable PostgreSQL `DATABASE_URL` and no local PGlite package. Therefore the required native `0042` UP/VERIFY/DOWN and synthetic database writer/reconciliation flow are recorded as an environment gate rather than as a PASS.

## Verification

| Gate | Result |
|---|---|
| `pnpm check` | PASS |
| Flexible, tenant-integrity, writer and reconciliation targeted suite | PASS — 10 passed; 9 explicit DB skips |
| Full Vitest suite | PASS — 548 passed; 83 explicit DB skips; 0 failed |
| `pnpm build` | PASS |
| PostgreSQL-only contract | PASS — 0 violations |
| `scripts/verify-0042-static.mjs` | PASS |
| `git diff --check` | PASS |

`REAL_DATA_WRITES=0` and `EXTERNAL_CONNECTORS_USED=0`.
