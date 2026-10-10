# Merchant page review continuation — 2026-10-09

Production report release 3f3665ed686ee67d0fd8bdaa9248a60cda737c9d was verified at 08:38:28Z: canonical CI 37885645516, 1121 tests without skips, public root/login 200, exact advisor bundle parity, anonymous dailyReport 401, platform/frontend active. Backup: predeploy-cutover-20261009T083347Z-3f3665ed686ee67d0fd8bdaa9248a60cda737c9d.dump. This does not verify a signed-in merchant report or factory day close.

Continued existing PR65 branch fix/merchant-page-integration-20261009 from df73b708d217a0a6c9f319f25e1ff4efa15d8d19. Existing dirty dist files were preserved.

Review repairs:
- Atomic expected-quantity predicate prevents stale stock-count adjustment; refresh/error guidance.
- Dead-stock SQL orders by numeric expression, not cast output alias.
- Historical AR excludes future paid receipts at Riyadh day boundary.
- Project resources use assignee identity, not display name.
- Agriculture API and dropdowns use database enum values.
- Tracking bounded to latest 200 points (server maximum 500), refreshes every 15 seconds.
- Shared retail/analytics/notification/expense screens require the underlying module AND route permission before child mounting. This does not grant inventory/accounting/report rights to cashiers.
- Employee directory and open incident lists have stable pagination.
- Cost-center creation uses a tenant transaction advisory lock before checking code/name. The single application writer is serialized; direct external SQL remains outside this guarantee. A database unique-index migration requires a separate existing-data reconciliation, without deleting duplicates.

Added actual PostgreSQL regressions for stale counts, executable dead-stock query/isolation, concurrent duplicate cost-center creation, and historical payment cutoff. Fresh full DB CI and release remain pending for this review head.

The 14 placeholder routes in the full specification remain placeholders; these 14 reviewer findings are a different count. No five-gate strategy engine, knowledge ledger, financial close or real factory acceptance is claimed.

## Team reconciliation and owner identity — 16:20 UTC continuation

PR65 review head 221768fda passed canonical CI 37907730827. Canonical advanced independently to 49ef06410 with Salla portal, public copy and session-derived email label. Preserved and merged all team changes; resolved only checkpoint ordering conflict retaining both histories. Its three failed tests asserted superseded public copy, not authorization behavior; updated copy assertions without removing isolation checks. Live authenticated owner allow-list contains user id 1; database identity 1 is ferad@halavhrb.com with admin role. Therefore this specific corporate account is PLATFORM_OWNER, not an ordinary tenant administrator. No owner grant, secret, tenant admission, or server/GitHub account changed. Fresh combined CI and safe publication pending.
