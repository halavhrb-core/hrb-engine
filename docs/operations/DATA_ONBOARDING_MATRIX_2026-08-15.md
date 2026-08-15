# HRB real-data onboarding matrix — 2026-08-15

## Policy

Production business tables remain **truthful**: no demo/fake rows are inserted to make dashboards look populated.
Data is loaded only after the corresponding source is reviewed and approved. Items still under business review are staged as `REVIEW_REQUIRED`, not guessed.

This matrix separates platform completion from business-data completion so deployment, security and mobile work can continue while operational details are still being reviewed.

## Current production truth before canonical cutover

The last read-only audit found the live release on an older SHA with 49 public tables and zero rows in the key business tables. The canonical migration path is expected to produce at least 90 tables (92 in the disposable verification). Do not start business imports until the canonical schema is live and verified.

## Load order

| Order | Dataset | Minimum authoritative fields | State | Production write |
|---|---|---|---|---|
| 1 | Tenant / legal organisation | tenant id, exact legal name, plan, CR evidence/hash, legal-data approver | REVIEW_REQUIRED | BLOCKED until human approval |
| 2 | Owner identity | owner email, authentication method, role | PARTIAL_FROM_SECURE_ENV | password/2FA remains owner-controlled |
| 3 | Branches / warehouses / operating locations | code, Arabic name, type, city, address/coordinates, active state | REVIEW_REQUIRED | BLOCKED |
| 4 | Users / roles | employee/identity reference, role, permissions, tenant | REVIEW_REQUIRED | BLOCKED |
| 5 | Vehicles | plate, type, make/model, year, capacity, status, insurance/registration metadata | REVIEW_REQUIRED | BLOCKED |
| 6 | Drivers | name, phone, ID reference, licence, status, assigned vehicle | REVIEW_REQUIRED | BLOCKED |
| 7 | Employees | employee code, name, department, job title, status, hire date, payroll identifiers | REVIEW_REQUIRED | BLOCKED |
| 8 | Customers | legal/display name, CR/VAT where applicable, contact, city, credit/payment terms | REVIEW_REQUIRED | BLOCKED |
| 9 | Inventory / spare parts | SKU/part number, name, category, unit, warehouse, opening qty/cost | REVIEW_REQUIRED | BLOCKED |
| 10 | Chart of accounts / opening balances | account code/name/type, parent, opening debit/credit, effective date | REVIEW_REQUIRED | BLOCKED |
| 11 | Suppliers / purchasing | supplier identity, CR/VAT, contacts, payment terms | REVIEW_REQUIRED | BLOCKED |
| 12 | Projects / contracts | project code, customer, dates, contract/BOQ values, status | REVIEW_REQUIRED | BLOCKED |
| 13 | Open shipments / trips | tracking/ref, customer, origin/destination, dates, vehicle/driver, cargo/value/status | REVIEW_REQUIRED | BLOCKED |
| 14 | Open invoices / receivables / payables | invoice ref, counterparty, date/due date, tax, amount, status | REVIEW_REQUIRED | BLOCKED |
| 15 | Documents | document class, owner entity, retention class, storage object | BLOCKED_S3 | BLOCKED until HRB_S3_* exists |

## Inputs already technically available (do not copy values into Git)

- `JWT_SECRET`: present on HRB705 and previously validated for required length.
- Microsoft application identifiers/secret variables: present, but the live credential probe must be valid before Microsoft login is marked complete.
- Google Maps browser/server variables: present; runtime probe is part of canonical deployment.
- `OWNER_MICROSOFT_EMAILS`: present in secure server environment; its value must stay out of Git/logs.
- `HRB_S3_*`: last audit reported these as missing; document uploads stay fail-closed until provided.

## Human-controlled gates

These are intentionally not inferred by automation:

1. Exact legal organisation name and CR evidence.
2. Named approver for legal-data admission / policy acceptance.
3. Owner password or interactive Microsoft/2FA login.
4. Operational master data still under business review.
5. Opening financial balances and their effective date.

## Import safety rules

- Stage → validate → dry-run/disposable DB → tenant-isolation check → production import.
- Every tenant-scoped row must carry the verified tenant id; never use `default`, `1`, or an invented tenant.
- Preserve source identifiers in an external-reference field when available so imports are idempotent.
- Reject duplicate plate numbers, tracking numbers, account codes and business identifiers before writes.
- Never create balancing/filler financial entries to force totals.
- Never seed DLQ, security, reliability, shipments, customers or invoices with demo records in production.
- After each dataset: record row counts, rejected rows and source checksum; do not claim completion from UI visibility alone.

## Next automatic step

Once the canonical release has deployed and the schema assertions pass, automation may prepare dry-run validators and empty import batches. Production row creation remains blocked only for the specific datasets whose authoritative business values are still `REVIEW_REQUIRED`.
