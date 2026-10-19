# Exact tenant receipt readback — 2026-10-19

Status: **NOT ACCEPTED**

## Scope

This continuation removes the known bounded-list ambiguity from the existing scan → local draft → owner review → canonical item path. It does not add a scanner, storage system, inventory movement, accounting entry, external connection, deployment or customer-data operation.

## Change

- Added `businessOnboarding.getPrefillReceipt({ requestId })` behind the existing tenant session and tenant-admin gate.
- The database query is constrained by both `tenant_id` and UUID `request_id`; it does not select the raw identifier or identifier hash.
- Added a fail-closed receipt mapper for known identifier types, bounded statuses, the three approved label colors, and canonical `inventory-item:<id>` references.
- The isolated onboarding client reconciles a resumed local receipt against this exact result, not absence from the latest 100 review records.
- Exact receipt state is refreshed after owner review and canonical zero-quantity item creation.
- The existing bounded review queue remains the owner-review list and now uses the same safe mapper.
- The PostgreSQL HTTP suite now asserts same-tenant exact readback, foreign-tenant null, and post-creation receipt readback.

## Evidence

- Code commit: `06ecdb94416ec110c948912e972459797ae8628a`
- Receipt mapper blob: `2f9b19099c640285f4aec248d0527f607acf77ed`
- Router blob: `9718d7142b577170272508f8517fee335247a3ce`
- Isolated UI blob: `d514eaf6f2dbed9d5f1a2f90aa10a30ba8fba4c1`
- PostgreSQL acceptance source blob: `480072cfeac676672d0bd49ccf80dee0b7cdb577`
- Pure test blob: `3f02830c6fcdb193e30d39d60b83f7011253e3d8`
- `node --experimental-strip-types --test scripts/onboarding-prefill-receipt.test.mjs`: 5 passed, 0 failed, exit 0.
- Exact remote structural contract: 12 passed, 0 failed.

## Unverified gates

The PostgreSQL cases were added but not executed. TypeScript, frozen-lock build and browser/TRPC acceptance were not executed. At 2026-10-19T19:11:11Z, GitHub exposed zero Actions runs and zero check runs for the exact code head. The immediately prior branch run [39299596321](https://github.com/halavhrb-core/hrb-engine/actions/runs/39299596321) ended `startup_failure` with zero jobs. Therefore this is code and contract evidence only, not database, browser, deployment or production acceptance.

## Next step

Restore GitHub job creation, then run the existing disposable PostgreSQL onboarding job on the exact head and require the same-tenant/foreign-tenant/post-item receipt cases plus frozen typecheck/build and browser/TRPC readback. Do not add the first stock movement before that gate passes.
