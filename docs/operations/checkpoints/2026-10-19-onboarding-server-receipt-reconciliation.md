# Local/server item-draft receipt reconciliation — 2026-10-19

Task: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018`  
Branch: `audit/phase1-prefill-idempotency-20261018`  
Code: `8fc4de070ee34f98bc7b953424858ef8ff040b4d`  
Status: **NOT ACCEPTED**

## Integrated change

- Reused the existing tenant-admin `listPrefillReviewQueue`; no route, table, scanner, dependency, or parallel receipt store was added.
- A resumed local receipt is initially labelled pending, not server-verified.
- Server readback must match request ID, identifier type, item display name, and approved label color before the current status and optional `result_reference` are stored with `verifiedAt`.
- A repeated equal readback does not increment the local revision or rewrite storage.
- A conflicting server record clears the stale local confirmation and increments the revision. A request absent from the server query remains unverified because the query is intentionally limited to 100 rows; it is not deleted and no replacement request is created.
- Storage write/readback now compares the entire confirmation object, and malformed persisted receipts cause the corrupt local draft to be discarded.
- After one server confirmation the UI refetches the server list; owner review and canonical item creation already refetch that list, so their later status/result receipt can reconcile into the same local draft.

## Verification

Command: `node --experimental-strip-types --test scripts/onboarding-scan-draft.test.mjs`

Result: **18 passed, 0 failed, exit 0**. Five new cases cover status/result-reference reconciliation, stable repeated readback, bounded-list absence, conflict invalidation, and malformed persisted receipt rejection. Thirteen prior materially related draft/scan contracts also pass.

Exact source blob readback:
- `scanDraft.ts`: `2caf7bd8923497bdd060d37b56b6825a1659aa98`
- `main.tsx`: `8bc56dd5d50ab322c631f3db6b368e9f91e6ddc9`
- test: `c1b869c79c50105a55174b7dbe95ecee50c07632`

GitHub Actions run [39299283209](https://github.com/halavhrb-core/hrb-engine/actions/runs/39299283209) targeted the exact code SHA but ended `BuildFailed/startup_failure` with zero jobs. Thus PostgreSQL isolation/concurrency, TypeScript/build, and actual browser/TRPC integration remain unverified. The pure reconciliation tests do not prove a database readback.

## Safety boundary and next gate

No new server write path, database/table, inventory movement, accounting entry, customer/production read or write, outbound message, merge, or deployment occurred. Next: restore Actions job startup and execute the exact-head PostgreSQL/typecheck/build/browser gate. The first stock movement remains prohibited until the approved-item database gate passes.
