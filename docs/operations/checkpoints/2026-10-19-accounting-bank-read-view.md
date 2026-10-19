# HRB daily operations — verified accounting bank read view (2026-10-19)

**Status:** CODE CANDIDATE; pure data-truth contract PASS; TypeScript/CI/PostgreSQL/live acceptance pending. No deployment, production write, customer data, bank connection, statement import, reconciliation, or external message.

## Dependency decision

The next onboarding dependency is still disposable-PostgreSQL acceptance for approved-request-to-item creation. It was not bypassed. GitHub run 39227778241 exposes only the internal path `BuildFailed`, ended `startup_failure`, and created zero jobs. Because no workflow definition can be read for that path, it was not re-run.

An independent daily-operations gap was therefore selected: the accounting bank page claimed Backend connection while containing only an `In Development` placeholder.

## Change

- Continued PR #79 on `audit/phase1-prefill-idempotency-20261018`; code head `926117746ecd7a4f2a51d9ff489a4ce3988dcd06`.
- Replaced `client/src/pages/accounting/BankAccounts.tsx` with a real tenant-scoped read-only view using the existing `accounting.getAccounts({ type: "asset" })` procedure.
- The server procedure derives account balance only from posted journal lines and the current server-session tenant.
- Added a strict classifier that displays only accounts explicitly categorized as bank/cash. It does not infer a bank from the account name or a generic asset category.
- Added strict numeric parsing: a verified zero remains zero; null, blank, boolean, malformed, comma-formatted, non-finite or object values render as `—`, never synthetic zero.
- The UI explicitly states that statement ingestion and reconciliation are not connected. No bank API, connector, table, dependency, or second accounting system was added.

## Verification

- Executed locally: `node --experimental-strip-types --test scripts/accounting-bank-account.test.mjs`.
- Result: 4 tests, 4 PASS, 0 FAIL.
- Covered explicit Arabic/English bank and cash categories, denial of name/generic-category inference, finite PostgreSQL numeric strings, preservation of real zero, and rejection of missing/malformed values.
- A TypeScript transpile attempt could not start because this isolated executor has no TypeScript package. No dependency was downloaded to manufacture a result.
- GitHub Actions run [39235646328](https://github.com/halavhrb-core/hrb-engine/actions/runs/39235646328) for exact code head `926117746ecd7a4f2a51d9ff489a4ce3988dcd06` ended `startup_failure` with path `BuildFailed` and zero jobs. It is neither a test failure nor a CI pass.

## Remaining gates

1. Restore a readable CI workflow/job and run exact-head TypeScript, tests, and build.
2. Execute the pending onboarding PostgreSQL suite before adding the first inventory movement.
3. Define tenant-scoped bank account master data, statement ingestion, matching, reconciliation, idempotency and audit before claiming a banking module.
4. Do not connect or send to a bank, ZATCA, or any financial/government service without the separate authorized and tested path.
