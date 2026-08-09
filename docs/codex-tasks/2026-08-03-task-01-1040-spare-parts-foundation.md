# CODEX TASK 01 — 10:40 Asia/Riyadh

Repository: `halavhrb-core/hrb-engine`
Branch: `hrb-phase3-orchestration`
Starting reference: latest branch state; verify remote HEAD before editing.

## Objective
Deliver a production-grade spare-parts domain foundation as a real multi-tenant module, not a visual mock.

## Scope
- Inspect existing inventory, integrations, maintenance, users, RBAC, audit, and accounting code before changing anything.
- Extend the shared data model with: spare_parts, part_numbers, part_equivalents, vehicle_compatibility, suppliers, supplier_parts, warehouses, stock_balances, stock_movements, purchase_orders, purchase_order_lines, reorder_rules.
- Reuse existing organizations, users, tenants, approvals, audit log, inventory, accounting, and integration registries.
- Implement tRPC/API procedures for list/create/update/archive/search/compatibility lookup/stock movement/reorder suggestions.
- Enforce tenant isolation, RBAC, input validation, idempotency where relevant, and immutable audit events.
- Build Arabic RTL responsive UI with fast search by OEM number, alternative number, barcode, vehicle make/model/year, and supplier.
- No mock data, no static KPIs, no duplicate pages.

## Acceptance
- Real DB migrations/schema.
- Real API and UI states: loading, empty, error, success.
- Unit + integration + tenant-isolation tests.
- Typecheck, tests, build pass.
- Commit and push only to `hrb-phase3-orchestration`.
- Do not touch `main`, do not force-push, do not deploy production.

## Output
FINAL_HEAD=
FILES_CHANGED=
DATABASE=
APIS=
TESTS=
BUILD=
PUSH=
BLOCKERS=
