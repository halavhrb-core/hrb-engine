# Verified continuation — 2026-10-12

The baseline browser run https://github.com/halavhrb-core/hrb-engine/actions/runs/38266026003 passed 18/18 scenarios on three engines in 59.3 seconds. Canonical run 38266026119 passed 1259 PostgreSQL tests, no skips, backup/restore and build. These runs precede the dependency security patch. The patched graph has zero full and production audit findings, with local TypeScript/build PASS; patched-head CI is required before production. Earlier setup/backlog below is historical and superseded for pinning, receipt UI and browser execution. Actual factory DVR/video/agent alert operation is not proven. See the current task and evidence receipt.

# HRB acceptance gate — 2026-10-12

Branch: `test/hrb-playwright-acceptance-20261012`. These tests are proposed, **not executed successfully**. Production deploy is NOT authorized by this document.

## Baseline and findings
- Canonical branch `hrb-phase3-orchestration` inspected at `5bc9a91890ff78fc36d6eeeb3661f9c06dd8f858`.
- Existing `pnpm test` executes Vitest; it does not prove browser click-through, login/roles or database persistence.
- InventorySector item form passed `costPrice`, `sellingPrice`, `minStock` fields that differ from the backend `unitCost`, `sellPrice`, `minQuantity`, `reorderPoint` schema. KPI fields also differed. Corrections included on this branch.
- Retail purchase backend has `recordGoodsReceipt`, but the reviewed RetailOperationsPage does not expose a receipt recording UI. An E2E partial receipt must not be reported PASS until it exists.
- `recordGoodsReceipt` only accepted status APPROVED; partial receipt changes status to PARTIALLY_RECEIVED. This branch permits another partial receipt and serializes order totals under the approval limit; integration validation remains pending.
- Inventory `moveStock` uses PostgreSQL conditional UPDATE in a transaction; the concurrent two-request test must still be run against disposable PostgreSQL data.
- Verify line item duplicate IDs, same invoice replay, idempotency and stock movement schema compatibility before declaring procurement ready.

## Setup (nonproduction only)
1. Add `@playwright/test` to devDependencies and commit regenerated `pnpm-lock.yaml` (avoid automatic version upgrades of unrelated dependencies). Install with `pnpm add -D @playwright/test`.
2. Install browsers with `pnpm exec playwright install --with-deps chromium firefox webkit`.
3. Run a separate, disposable staging environment with PostgreSQL and synthetic owner + two tenant accounts; enable the inventory module for tenant A. Do not point this suite at HRB705 or hrb.it.com.
4. Provide masked environment secrets `HRB_E2E_BASE_URL`, `HRB_E2E_OWNER_EMAIL`, `HRB_E2E_OWNER_PASSWORD`, `HRB_E2E_TENANT_A_EMAIL`, `HRB_E2E_TENANT_A_PASSWORD`, `HRB_E2E_TENANT_B_EMAIL`, `HRB_E2E_TENANT_B_PASSWORD`. Do not print passwords.
5. Execute `pnpm exec playwright test`. Keep screenshot, trace, video and logs attached to the commit SHA. A missing fixture is BLOCKED, not PASS.

## Blocking test backlog
- Partial receive 3/10 then 7/10 (and reject 8/10), verify approval and reconciliation and saved quantities after logout/login.
- Real tenant A/B and cross-branch negative tests on direct backend API, not only UI; denial should be 403/404 without leakage.
- Two concurrent stock decrements when only one can succeed; check one ledger movement, correct final balance and no duplicate reference.
- Repeat same goods receipt and same invoice concurrently; reject or deduplicate by idempotency key, never apply inventory twice.
- Visual broken links and no duplicate business destinations; route authorization plus no console errors on Chromium, Firefox, WebKit.
- Evidence dashboard: no malformed links, undefined or fabricated progress.
- Finish with disposable DB migration, restore, typecheck, Vitest, build, E2E and deployment/runtime SHA equality; do not deploy if any mandatory gate is missing.

## Evidence
Report each test as PASS, FAIL or BLOCKED with timestamp, commit SHA, browser, route, tenant scope, database fixture and artifact URI. Do not interpret source-code inspection as successful browser testing.
