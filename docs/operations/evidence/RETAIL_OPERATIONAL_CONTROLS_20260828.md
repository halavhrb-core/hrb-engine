# Retail operational controls — 2026-08-28

## Scope

This change introduces one tenant-confined operating path for supermarket branch duties. It does not add a second ERP, database, branch, repository, data store, production integration, bank connection, camera stream, surveillance archive or source-system write-back path.

## Implemented control model

| Domain | Implemented control | Explicit non-capability |
|---|---|---|
| Role scope | A server-side grant binds an active tenant member to a role, branch, optional warehouse, optional cash drawer, action set, amount ceiling and expiry. | A browser cannot submit a tenant, role or scope to widen itself. |
| Owner decision | The owner shell receives the pending decision queue and can approve/reject/revoke time-bounded receipts. Requesting staff receive state and amount limit only; the approver identity is not exposed. | The decision does not initiate a bank transfer or disclose the owner dashboard. |
| Purchasing | Cashier-buyer creates a request; the owner approves within a limit; goods receipt records delivered quantities; a distinct central accountant matches the receipt; only then can a payment *request* be sent to the owner. | The creator cannot approve, the receiver cannot match their own receipt, and the matched accountant still cannot pay externally. |
| Shift close | Cashier declares the close against their drawer and shift. A distinct shift reviewer reviews or disputes it. | A cashier cannot review their own close. |
| Connector readiness | `SHAMEL`, generic POS, ONVIF NVR, sensor and signed-export contracts require provider documentation hash, synthetic evidence and owner approval before the local profile is marked active. | `ACTIVE` does not claim a vendor was contacted; write-back is false and direct profile activation is fail-closed. |
| Camera treatment | The event layer accepts reduced metadata only and rejects image/video/audio, URLs, Base64, plate, facial/biometric and credential fields. | HRB stores no camera stream, plate, face or biometric material in this path. |

## Local evidence

| Gate | Result |
|---|---|
| PostgreSQL provisioner | PASS — local disposable PostgreSQL, 151 public tables, migrations `0045`, `0046`, and `0047` applied |
| Retail control static contract | PASS — 4/4 |
| Native PostgreSQL control tests | PASS — 3/3 (cross-tenant FK rejection, duplicate supplier invoice/self-review rejection, connector evidence gate) |
| Full suite with local PostgreSQL | PASS — 654/654 |
| Production build | PASS |
| Protected UI route without login | PASS — `/retail/operations` resolves to the platform's unauthenticated entry instead of revealing branch or finance data |

## External-provider boundary

Public research confirmed that multiple products use the name `المحاسب الشامل`. Their published pages describe accounting, inventory, POS and electronic invoicing, but did not provide the authenticated API/webhook contract needed to activate a real adapter. The exact vendor, edition, deployment model, official interface documentation and owner source authorization remain mandatory before any real connector attempt.

ONVIF Profile T documents motion/tamper event and metadata abilities; Profile M documents analytics metadata/event interfaces, including optional vehicle/plate/face capabilities. These technical capabilities do not authorize HRB to receive restricted personal data. The implemented contract rejects those fields.

## Outcome

`REAL_DATA_WRITES=0`

`EXTERNAL_CONNECTOR_READS=0`

`EXTERNAL_PAYMENT_EXECUTION=0`

No real employee, supplier, cash, POS, camera, accounting or bank record was entered, read or changed.

## References

[1]: https://amansoft.pro/ "المحاسب الشامل ERP — أمان سوفت"
[2]: https://almohasibalshamel.com/ "المحاسب الشامل ERP"
[3]: https://www.onvif.org/profiles/profile-t/ "ONVIF Profile T"
[4]: https://www.onvif.org/profiles/profile-m/ "ONVIF Profile M"
