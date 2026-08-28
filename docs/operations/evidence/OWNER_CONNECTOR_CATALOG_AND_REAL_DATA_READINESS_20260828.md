# Owner connector catalog and real-data readiness — 2026-08-28

## Decision

The platform has a validated **synthetic operational readiness** for the optional connector catalog. It does **not** have authority or provider evidence to read, import or validate a real POS, camera/NVR, accounting, supplier, employee, bank or other business source in this task. No real data was accessed.

> A catalog option is not an integration. A provider name, a link, a camera model or an application key does not establish a lawful, secure or technically verified data connection.

## Implemented catalogue model

Every tenant sees optional service classes and can ignore them without changing the base HRB operating path. The exact vendor is selected and labeled by the business owner; HRB does not force `المحاسب الشامل`, a camera vendor, a POS vendor or any other named application.

| Optional service class | Owner action | Required before real data | Default state |
|---|---|---|---|
| Generic POS / cashier | Register provider label and a read-only source profile | Exact vendor/version, least-privilege export/API method, source authorization, synthetic evidence, approval | Not configured |
| Generic accounting / ERP, including Shamel if applicable | Register the actual product name/edition | Official interface or signed-export format; no name-only connection | Not configured |
| ONVIF camera/NVR | Register a source profile for reduced events only | Device/NVR identity, network isolation, lawful camera operation, owner authorization, synthetic event test | Not configured |
| Sensors / scales | Register event/signed-export source | Device identity, measurement schema, event test and retention rule | Not configured |
| Signed CSV/Excel export | Register a governed source profile | Owner/source attestation, approved columns, sample test and reconciliation | Not configured |
| Custom read-only provider | Register provider label with constrained source category | Official documentation, an approved read-only method and synthetic evidence | Not configured |

A contract progresses only through `PENDING_VENDOR_EVIDENCE -> SYNTHETIC_TEST_READY -> APPROVED_READ_ONLY`. Direct profile activation fails closed. The `APPROVED_READ_ONLY` state means the HRB-side governance contract is accepted; it is **not** a claim that a provider has been contacted, a camera is streaming, a POS is live or a vendor credential has been verified.

## Acceptance gates for a real source

| Gate | Evidence owner must supply or approve | Current result |
|---|---|---|
| Business identity and permitted source | Actual tenant/owner admission and source owner | Not supplied for this task |
| Exact provider and edition | Vendor, product version, cloud/on-premise model and chosen service class | Not supplied for this task |
| Official interface | API/webhook documentation or approved signed export format | Not supplied for this task |
| Least privilege | Read-only scope, source account ownership and no bank/payment authority | Not supplied for this task |
| Privacy and retention | Purpose, fields, retention, role access and camera notice/controls where applicable | Not admitted for this task |
| Synthetic acceptance | Disposable data, signature/idempotency, reconciliation and rollback evidence | PASS |
| Owner decision | Explicit time-bound approval for that exact source and scope | Not supplied for this task |
| Live health receipt | Provider-specific connection check without leaking a credential | Cannot run without the provider details and authorization |

## Test evidence

| Check | Result |
|---|---|
| Migrations | PostgreSQL `0045`–`0048` applied to a disposable local database |
| Catalog/owner UI contract | PASS — 3/3 |
| Route/RBAC/catalog/integration regression | PASS — 12/12 |
| Complete PostgreSQL-backed suite | PASS — 657/657 |
| TypeScript check | PASS |
| Production build | PASS |
| Unauthenticated owner catalog route | Redirected to public entry; it disclosed no tenant, source or configuration data |
| Local test cleanup | Required cleanup after validation; no test business records retained |

## Counters

`REAL_DATA_WRITES=0`

`REAL_DATA_READS=0`

`EXTERNAL_CONNECTOR_READS=0`

`EXTERNAL_PAYMENT_EXECUTION=0`

`CAMERA_MEDIA_INGESTION=0`

## Implementation outcome

The owner now has a visible route at `/owner/connector-catalog`, available from institution settings, to view optional retail service classes, select an actual provider label, start a contract request against an already-registered read-only source profile, and revoke an optional service. It does not request or display passwords, tokens, URLs, raw source configuration, camera media, employee data, accounting entries, cash values or bank data.

## References

[1]: https://amansoft.pro/ "المحاسب الشامل ERP — أمان سوفت"
[2]: https://almohasibalshamel.com/ "المحاسب الشامل ERP"
[3]: https://www.onvif.org/profiles/profile-t/ "ONVIF Profile T"
[4]: https://www.onvif.org/profiles/profile-m/ "ONVIF Profile M"
