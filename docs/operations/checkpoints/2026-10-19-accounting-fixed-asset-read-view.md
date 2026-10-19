# 2026-10-19 fixed-asset posted-ledger read view

Status: **NOT ACCEPTED / CODE CANDIDATE**

PR79 replaces the false FixedAssets placeholder with a tenant-scoped read over existing asset accounts and posted journal balances. It accepts only the canonical Saudi-template fixed-asset code 1210 or an explicit fixed-asset category; account names and generic asset categories do not qualify. Missing or malformed balances remain unknown.

## Evidence

- Code commit: `f133ca5c2d1d640c5243e025cdf36631d98458f5`
- Existing read path: `accounting.getAccounts({ type: "asset" })`
- Pure test: `node --experimental-strip-types --test scripts/accounting-fixed-assets.test.mjs` — 4 passed, 0 failed.
- Exact blob readback matched the four committed files.
- GitHub Actions run `39250174303` ended `startup_failure` with zero jobs.

## Limits

This is a posted-ledger account view, not an asset register. Individual asset identity, acquisition details, useful life, depreciation method/schedule, accumulated depreciation, transfers, disposals and ledger reconciliation do not exist or remain unverified. No PostgreSQL acceptance, production deployment, customer-data write or external connection occurred.
