# HRB Phase 1 — tenant-safe owner review for scanned item drafts (2026-10-19)

**Status:** CODE CANDIDATE; pure transition contract PASS; PostgreSQL/CI/live preview acceptance pending. No production change, inventory write, customer-data access, or external message.

## Change

- Continued PR #79 on `audit/phase1-prefill-idempotency-20261018`; code head `13ed35fb188e07c7d10aadb8a1a856d9a7174a41`.
- Added a tenant-admin review queue over the existing `business_prefill_requests` and immutable onboarding audit evidence. It returns request ID, type, status, proposed name and approved label color; it omits the raw identifier and identifier hash.
- Added one transactional approve/reject operation. `SELECT ... FOR UPDATE` serializes concurrent decisions on the existing tenant-scoped row. Replaying the same terminal decision returns the original state without a second review audit; an opposite terminal decision fails closed.
- Approval requires a valid item draft. Rejection requires a reason. Both actions are scoped by the server session tenant, and the UI states that the decision creates no inventory item, stock movement, or accounting entry.
- Added owner-review controls to the existing isolated onboarding client and allowlisted only the two review procedures in its restricted router.
- No table, branch, dependency, scanner, item store, or workflow was added.

## Verification

- Executed locally: `node --experimental-strip-types --test scripts/onboarding-prefill-review.test.mjs`.
- Result: 4 tests, 4 PASS, 0 FAIL. Covered first approval and replay, first rejection and replay, missing-draft denial, opposite terminal conflict, and source-pending denial.
- Expanded the disposable PostgreSQL suite to cover list isolation between two tenants, cross-tenant review denial, persisted reviewer/time, and exactly one approval audit. **These database cases were not executed** because no disposable PostgreSQL channel is available.
- GitHub Actions run [39221738380](https://github.com/halavhrb-core/hrb-engine/actions/runs/39221738380) for exact code head `13ed35fb188e07c7d10aadb8a1a856d9a7174a41` ended `startup_failure` before any job executed. This is not a test failure and not a CI pass.

## Integration boundary found

The canonical `inventory.createItem` path requires a SKU and currently performs a direct insert without a request provenance/idempotency key. Connecting the onboarding draft directly would therefore risk duplicate item effects and invent a SKU mapping. This change deliberately stops at owner approval. The next safe implementation step is to add or reuse a canonical idempotent item-creation contract that consumes an approved request exactly once, then prove item readback and tenant isolation in disposable PostgreSQL before any stock, accounting, or report flow.

## Remaining gates

1. Run the full updated onboarding PostgreSQL suite with migrations on loopback PostgreSQL.
2. Run exact-head frozen-lock typecheck, onboarding tests, and build when CI jobs can start.
3. Add/reuse canonical item-creation idempotency and SKU mapping; prove one approved request creates at most one tenant item.
4. Verify the HTTPS preview and physical phone camera without uploading customer video.
5. Continue daily-operation extraction only after the approved-record-to-item boundary is accepted.
