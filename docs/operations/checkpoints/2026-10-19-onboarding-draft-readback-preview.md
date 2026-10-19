# Verified resumable draft save and selected-item preview — 2026-10-19

Task: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018`  
Branch: `audit/phase1-prefill-idempotency-20261018`  
Code: `66ae017364395ab6b18ba5f1a89d755b404cab2d`  
Status: **NOT ACCEPTED**

## Integrated change

- The existing tenant/user-scoped local scan draft keeps one `draftId` and increments a revision on every save.
- A save succeeds only after storage readback exactly matches the draft identity, revision, identifier type/value, item name, approved label color, and server request receipt.
- An unchanged draft retains its server receipt; editing the item, identifier, identifier type, or color removes that receipt and requires a new explicit server confirmation.
- The onboarding screen previews the selected saved item, revision, time, approved `DARK_PINK` / `BLUE` / `YELLOW` color, and confirmation state.
- A storage event updates only the exact current tenant/user key across tabs. No global draft listener or cross-tenant fallback was added.
- Legacy version-1 local drafts without a revision resume at revision 1. No new dependency, table, scan engine, or storage system was added.

## Verification

Command: `node --experimental-strip-types --test scripts/onboarding-scan-draft.test.mjs`

Result: **7 passed, 0 failed, exit 0**.

The contracts cover tenant/user isolation, the three colors, opaque GS1-shaped QR input without date/lot inference, corrupt-data discard, stable draft identity with revision/readback, receipt preservation/invalidation, and fail-closed storage mismatch.

GitHub Actions run [39283024625](https://github.com/halavhrb-core/hrb-engine/actions/runs/39283024625) targeted the exact code SHA but ended `BuildFailed/startup_failure` before creating a job. Therefore PostgreSQL, frozen-lock TypeScript/build, browser storage/HMR, and physical camera acceptance did not execute.

Repository history narrows the external Actions blocker: run [38595258397](https://github.com/halavhrb-core/hrb-engine/actions/runs/38595258397) completed all five canonical jobs on 2026-10-14; run [38696455770](https://github.com/halavhrb-core/hrb-engine/actions/runs/38696455770) was the first observed `startup_failure` with zero jobs on 2026-10-15. The only source change between those SHAs was the orchestrator lock JSON, not a workflow definition. This supports a repository/org Actions-startup incident, but it does **not** identify whether policy, billing, or service availability is the exact cause.

## Safety boundary and next gate

No inventory item, movement, accounting entry, production/customer data, external message, merge, or deployment was created. The first stock movement remains prohibited until the approved-item PostgreSQL concurrency/isolation/readback gate passes. Next: an HRB repository/org administrator restores job startup, then run the exact-head PostgreSQL/typecheck/build gate and browser/physical-camera acceptance.
