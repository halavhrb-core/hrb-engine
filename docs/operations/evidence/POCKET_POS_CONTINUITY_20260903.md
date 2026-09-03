# HRB Pocket POS Continuity — 2026-09-03

Repository: `halavhrb-core/hrb-engine`
Branch: `hrb-phase3-orchestration`
Implementation parent: `529bb7adf3f5e8358d90a2ecf7dc3603dc265993`

## Scope

This is a platform capability, not a customer-specific customization. No store identity, customer phone number, WhatsApp binding, or email-specific flow is part of this change.

## Operational pain converted into reusable HRB capabilities

- Pocket POS: an authenticated cashier can continue sales from a phone or browser when the dedicated POS device is unavailable.
- Barcode acquisition sources are explicit: `MOBILE_CAMERA`, `BLUETOOTH_SCANNER`, or `MANUAL`.
- Barcode lookup resolves against the tenant inventory/grocery/spare-parts catalogs before the line enters the cart.
- The unfinished cart persists locally per branch and cash drawer and is restored after refresh/reopen.
- Local persistence is continuity state only. Final price, stock and authorization remain server-authoritative at checkout.
- Checkout reuses a stable sale reference; the server's `(tenant_id, sale_ref)` idempotency contract prevents a retry from decrementing stock twice.
- A narrow customer display mirrors only item name, quantity, unit selling price and total. Inventory balance, cashier scope and cash-drawer data are excluded.
- Camera barcode scanning sends only the decoded symbol; the scanner component does not upload barcode images.
- A committed sale remains an operational receipt until the approved fiscal-invoicing path produces the statutory invoice; the Pocket POS does not falsely label an operational receipt as a compliant tax invoice.

## Files

- `client/src/pages/retail/POSCashier.tsx`
- `client/src/components/BarcodeScanner.tsx`
- `client/src/pages/retail/RetailDashboard.tsx`
- `server/routers/retail-pocket-pos.contract.test.ts`

## Existing server guarantees reused

- `server/routers/retailVisualControl.ts` locks stock before checkout and rejects insufficient stock.
- `retail_emergency_sales` has tenant-scoped unique sale references.
- Sale lines and inventory movements are committed through the same server transaction.
- Retail operational scope binds a cashier to the tenant, branch and cash drawer.

## Deployment gate

Publication is successful only when the canonical deployment receipt proves the deployed SHA equals the current remote branch SHA, the HRB service is active, and local/public HTTP health passes. Automatic application rollback remains armed on deployment failure.
