# Zero-Friction Onboarding and Source Mirror

## Scope and canonical boundary

This design extends **only** `halavhrb-core/hrb-engine` on `hrb-phase3-orchestration`. It uses the existing PostgreSQL tenant model, `tenant_registrations`, `tenant_subscriptions`, `legal_data_admissions`, `source_registry`, `intake_*` records, and `smart_edge_*` evidence path. It creates neither a second platform, a second database, a shadow tenant, nor a second import engine.

No production, customer connection, provider credential, external lookup, or real business data is used during implementation or tests.

## Entry levels

| Level | Purpose | Server state | Real data policy |
|---|---|---|---|
| `QUICK_LOGIN` | Authenticate through an enabled identity channel. | Identity session only; no organisation profile is requested. | No business records are accepted. |
| `EXPLORATION` | Let an authenticated user inspect the product, modules, templates, and connection journey. | Existing tenant membership and route guard only. | No business records are accepted. |
| `REAL_BUSINESS_ACTIVATION` | Start the tenant activation journey. | Tenant-scoped activation record plus trial entitlement candidate. | Admission remains locked until the existing Legal Data Admission Gate approves it. |

Identity channels are exposed truthfully. A channel is `READY` only when the server is configured to perform it; otherwise it is `EXTERNAL_GATE` and cannot manufacture a success receipt in the browser. Business-owner authority is tenant-scoped and never satisfies the separate platform-owner allow-list.

## Tenant activation and trial

An activation starts a **30-day** `TRIAL` entitlement in the existing `tenant_subscriptions` model and records the activation journey for the same tenant. Conversion to a paid subscription changes entitlement metadata in place; it does not copy data or create a trial database. `TRIAL` alone never overrides `evaluateLegalDataAdmission`: registration verification, privacy notice, DPA, retention, incident-response, tenant-isolation, residency, and any required consent remain enforced.

## Roles

The tenant receives ready-made templates: Business Owner, General Manager, Branch Manager, Accountant, Finance Manager, Cashier, Inventory Manager, Warehouse Worker, HR Manager, Employee, Driver, Auditor, and Read Only. Each template is a tenant-scoped, auditable starting point. Only an eligible business administrator may copy, customise, disable, or create a tenant role. There is no hard delete. Platform-owner rights cannot be granted, copied, or inferred from any tenant role.

Template permissions are represented as controlled module/action/scope policy data. Branch, warehouse, department, camera, POS, and account constraints remain optional scope rules and cannot broaden server-side module permissions. Server enforcement remains the source of truth.

## Business prefill and passport

A prefill request stores only the identifier type, normalised identifier, request state, declared source method, and an audit receipt until an approved connector or verified document result exists. The browser does not pretend to have performed a commercial-register lookup. QR/barcode, commercial-registration input, official document, official connector, and manual paths all terminate in `PREFILL_PENDING_CONFIRMATION` or a verified server result.

A Business Passport is a revocable, tenant-bound dynamic reference. It contains no secret or credential. The server may return a short connection reference and signed one-time hand-off token only after tenant-scoped authorisation. Its current contents are resolved from canonical data each time and contain only business identity state, approved source references, mapping versions, branch profile references, and intake configuration references.

## Source Mirror and universal intake

`source_registry` remains provenance storage and `intake_*` remains the only structured ingestion pipeline:

```text
Source method → source mirror registration → source registry/version →
RAW snapshot → staging → mapping → validation → dry run → owner review →
approval → apply → read-back → reconciliation → audit
```

All source methods (`API`, `READ_ONLY_DB`, `CSV`, `EXCEL`, `SFTP`, `WEBHOOK`, `LOCAL_AGENT`, `POS`, `ACCOUNTING`, `BACKUP`, `PASSPORT`, `MANUAL`, `DOCUMENT`, `GPS_IOT`, `CAMERA_NVR`) register as **read-only** by default. Connector credentials remain outside the browser and outside source-mirror records. Write-back is disabled by default and requires a separately approved gate.

The universal contract registry names the requested enterprise entities (business, branch, licence, user, employee, employee credential, customer, supplier, account, journal, invoice, payment, warehouse, inventory item, stock movement, POS device, cashier shift, camera, camera event, GPS device, vehicle, document, and compliance credential). It is a staging/mapping contract registry until an entity has an allowlisted canonical write path. An unsupported entity is quarantined or remains `DRY_RUN_ONLY`; it is never written through generic dynamic SQL.

## Reconciliation, media, and smart layer

Reconciliation always exposes source counts/totals, canonical counts/totals, matched, differences, unmapped, duplicate, missing, and review-required outcomes before acceptance. Camera and NVR records are metadata/evidence references only; video remains in NVR or object storage. GPS records are operational event references and remain subject to location consent. The AI sequence is fixed: read, analyse, suggest, human approval, then a separately approved automation gate. Direct AI writes are prohibited.

## Completion boundary

The implementation may prove synthetic contracts, route wiring, tenant boundaries, audit lineage, no-hard-delete, staging, dry-run, and truthful UI. It cannot claim external provider, insurer, registry, camera, GPS, POS, bank, or customer-system connectivity without independent configuration and execution evidence.
