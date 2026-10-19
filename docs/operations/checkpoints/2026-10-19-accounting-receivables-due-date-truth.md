# Receivables due-date and amount truth — 2026-10-19

## Outcome

The existing receivables-aging path now keeps invoices with no due date in an explicit `unknown` bucket. It no longer substitutes the invoice creation date and therefore no longer labels an undated invoice as overdue without evidence.

Amounts are parsed with a strict, reusable contract. Verified zero remains zero. Missing, blank, boolean, malformed, non-finite and negative outstanding values remain unknown; an incomplete source amount makes the aggregate total incomplete instead of silently converting it to zero.

## Scope and evidence

- Task: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018`
- Branch: `audit/phase1-prefill-idempotency-20261018`
- Code head: `5fe921f23cf0a3f541ac5c169484c3f4d6b38f4e`
- Changed paths:
  - `server/routers/accountingBaseline.ts`
  - `client/src/pages/accounting/Receivables.tsx`
  - `shared/accounting-receivables.ts`
  - `scripts/accounting-receivables.test.mjs`
  - `package.json`
- Exact GitHub readback matched all five code blobs.
- Command: `node --experimental-strip-types --test scripts/accounting-receivables.test.mjs`
- Result: 5 passed, 0 failed.
- GitHub Actions run `39269034970`: `startup_failure`, zero jobs. No retry was attempted because no job definition/effect executed.

## Boundaries and blockers

- PostgreSQL acceptance, exact-head TypeScript and production build did not run.
- The invoice schema has no currency column while payments carry a currency. The current source therefore does not prove multi-currency receivable settlement. No exchange rate, currency conversion or same-currency assumption was invented.
- No schema, dependency, workflow, external connector or second accounting store was added.
- No deployment, customer-data access, payment, ZATCA action or outbound message occurred.

## Next acceptance

Run a disposable PostgreSQL test covering two tenants, dated and undated invoices, paid and partially-paid cases, then add an explicit invoice-currency contract and match payments only when currency evidence agrees.
