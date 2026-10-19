# HRB Phase 1 — exactly-once inventory item from an approved scanned draft (2026-10-19)

**Status:** CODE CANDIDATE; pure contract PASS; PostgreSQL/CI/live preview acceptance pending. No deployment, production write, customer-data access, stock movement, accounting entry, or external message.

## Change

- Continued PR #79 on `audit/phase1-prefill-idempotency-20261018`; code head `57cddaec2334b03ff662657741d343bf7340a318`.
- Added one bounded procedure, `inventory.createItemFromApprovedPrefill`, to the isolated onboarding router. It reuses the canonical `inventory_items` table and the existing inventory legal-admission/module/RBAC procedure; it does not add a second item store or scanner.
- The owner must supply an explicit SKU. The approved item draft supplies the name and one of the three already-approved label colors (`DARK_PINK`, `BLUE`, `YELLOW`). No GTIN, lot, or expiry value is inferred from a barcode or GS1 Digital Link.
- A tenant-scoped `SELECT ... FOR UPDATE` locks the prefill request. The existing `business_prefill_requests.result_reference` stores `inventory-item:<id>` as the durable exactly-once receipt in the same transaction as item creation and the audit.
- A same-request/same-SKU retry returns the original tenant item without a second audit. A changed SKU, invalid reference, missing tenant item readback, non-approved draft, or foreign-tenant request fails closed.
- The initial item is deliberately created with quantity, reorder thresholds, cost, and selling price set to zero. The response and audit state that no stock movement or accounting entry was created.
- The review UI exposes the action only for an approved draft, shows an existing receipt, and states the zero-quantity/no-movement/no-accounting boundary.

## Verification

- Executed locally: `node --experimental-strip-types --test scripts/onboarding-prefill-inventory.test.mjs`.
- Result: 5 tests, 5 PASS, 0 FAIL. Covered the three approved colors, approved-only creation, bounded receipt parsing, same-SKU replay, changed-SKU conflict, and missing tenant readback fail-closed.
- Expanded `server/onboarding/enrollment.db.test.ts` with a disposable PostgreSQL acceptance case for six concurrent calls, one item, one audit, zero quantity, no movement, changed-SKU conflict, and foreign-tenant denial. **This database case was not executed** because no disposable PostgreSQL channel is available.
- GitHub Actions run [39227778241](https://github.com/halavhrb-core/hrb-engine/actions/runs/39227778241) for exact code head `57cddaec2334b03ff662657741d343bf7340a318` ended `startup_failure` before any job executed. It is neither a test failure nor a CI pass.

## Remaining gates

1. Run the complete updated onboarding suite on disposable PostgreSQL, including migrations and legal-admission setup.
2. Run exact-head frozen-lock typecheck, onboarding tests, and build when GitHub Actions can start jobs.
3. Only after the item receipt is database-proven, add the first explicit inventory movement/readback boundary; keep accounting and reports downstream of an accepted movement.
4. Verify the HTTPS preview and physical phone camera without uploading customer video.
5. Keep PR #79 Draft / NOT ACCEPTED; do not deploy or transfer until an HRB-owned destination and all acceptance gates are verified.
