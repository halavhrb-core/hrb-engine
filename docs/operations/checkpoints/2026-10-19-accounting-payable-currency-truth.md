# 2026-10-19 supplier payable currency-truth read fix

Status: **NOT ACCEPTED / CODE CANDIDATE**

PR79 now returns the purchase-request currency with each tenant-scoped supplier payment request. The Payables view no longer labels every amount as SAR and no longer converts missing, negative, boolean or malformed amounts to zero. It displays an amount only when both a nonnegative numeric value and an explicit three-letter currency code are present.

## Evidence

- Code commit: `ece94fbb1d2c2e369dc76b4dd2a59c7610b95798`
- Router read: `retailPurchaseWorkflow.listPaymentRequests` selects `q.currency` through the existing tenant-qualified receipt/purchase joins.
- UI: `client/src/pages/accounting/Payables.tsx` uses strict amount and currency parsing.
- Pure test: `node --experimental-strip-types --test scripts/accounting-payables.test.mjs` — 4 passed, 0 failed.
- Exact-head source readback matched the five committed blobs.
- GitHub Actions run `39241532190` ended `startup_failure` with zero jobs.

## Limits

This is a truthful read/display repair, not a complete accounts-payable ledger. Supplier aging, due dates, settlement, journal linkage and reconciliation remain absent/unverified. No PostgreSQL acceptance, real supplier payment, bank connection, ZATCA transmission, deployment or customer-data write occurred.
