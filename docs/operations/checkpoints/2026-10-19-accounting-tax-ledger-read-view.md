# 2026-10-19 tax-liability posted-ledger read view

Status: **NOT ACCEPTED / CODE CANDIDATE**

PR79 replaces the false TaxZakat backend-connected placeholder with a tenant-scoped read of explicitly classified tax-liability accounts and posted-journal balances. It accepts canonical Saudi-template code 2120 or an explicit VAT/tax-liability category; names and generic liability categories do not qualify. Missing or malformed balances remain unknown.

## Evidence

- Code commit: `135141de3a35370e3238c1e889f12f799cb6df86`
- Existing read path: `accounting.getAccounts({ type: "liability" })`
- Pure test: `node --experimental-strip-types --test scripts/accounting-tax-ledger.test.mjs` — 4 passed, 0 failed.
- Exact blob readback matched the four committed files.
- GitHub Actions run `39260515095` ended `startup_failure` with zero jobs.

## Limits

This is an accounting-liability read, not a VAT or zakat return. Input/output VAT separation, filing periods, adjustments, return generation, zakat calculation and ZATCA submission are absent or unverified. No legal/compliance file was changed. No PostgreSQL acceptance, production deployment, customer-data write or government connection occurred.
