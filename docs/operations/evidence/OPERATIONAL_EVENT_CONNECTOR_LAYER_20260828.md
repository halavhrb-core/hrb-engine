# Operational Event Connector Layer — Evidence

**Repository:** `halavhrb-core/hrb-engine`
**Branch:** `hrb-phase3-orchestration`
**Scope:** metadata-only operational events above the canonical source mirror and owner authorization layer.
**Data posture:** synthetic PostgreSQL only; no customer, owner, camera, sensor, POS, NewPoint, or production data used.

## Implemented surface

The canonical application now contains `operationalEvents`, wired through `appRouter`, a guarded owner route at `/owner/operational-events`, and a discoverable Settings link. The layer accepts only tenant-bound operational metadata from approved read-only source mirrors and exposes the following source classes: POS, camera, sensor, ERP, local agent, and signed batch.

The event model intentionally does **not** accept or store image, video, audio, media URLs, Base64, number plates, facial data, biometrics, passwords, credentials, secrets, API keys, tokens, or webhooks. A camera-originated record may carry a permitted vehicle token or vehicle class only after the owner has linked the source; it is not a captured plate or a visual identity.

| Capability | Behaviour |
|---|---|
| Source profile | Starts `PENDING_APPROVAL`; it requires a tenant administrator and a source mirror configured as `READ_ONLY` with write-back disabled. |
| Event staging | Stores only reduced metadata and an evidence hash; duplicate external-event and duplicate-evidence attempts are ignored through tenant-qualified constraints. |
| Vehicle/POS correlation | Produces `REVIEW_REQUIRED` only, with a maximum 15-minute time delta. It never creates an invoice, journal entry, payment, supplier, or inventory movement. |
| Review | A tenant administrator may confirm or reject an existing correlation. This changes correlation state only; it has no financial side effect. |
| Audit | Creation, activation, event staging, proposal, and review write append-only event audit records. |

## Native PostgreSQL evidence

Migration `0044_operational_event_connector_layer.sql` was applied to disposable PostgreSQL 16.15 after a native migration defect was discovered and repaired. The initial design referenced `(tenant_id,event_id)` without a unique target; the final migration creates `operational_observed_events_tenant_event_uq`, so PostgreSQL accepts the composite foreign key from the correlation table.

The native test suite verified that a profile cannot cross tenants, that duplicate source events are rejected, that image and plate payloads violate the PostgreSQL check constraint, and that a correlation defaults to `REVIEW_REQUIRED` and cannot reference an event from another tenant.

```text
TYPECHECK=PASS
OPERATIONAL_EVENT_CONTRACT_TESTS=PASS (5/5)
OPERATIONAL_EVENT_NATIVE_POSTGRES_TESTS=PASS (3/3)
FULL_SUITE_WITH_SYNTHETIC_POSTGRES=PASS (105 files, 647 tests, 0 failed, 0 skipped)
BUILD=PASS
REAL_DATA_WRITES=0
EXTERNAL_CONNECTOR_READS=0
WRITE_BACK=OFF
AUTO_INVOICE_CREATION=OFF
AUTO_PAYMENT=OFF
```

## Deliberate boundaries

`الفوري` and `الشامل` were not mapped to a live vendor integration because the commercial provider identity and its official API/Webhook documentation were not supplied or verified. The UI and router therefore show an honest source state rather than a false live connection. A provider-specific adapter may be added only after the owner selects a provider, grants authorization, and the provider contract is reviewed for read-only scopes, webhook signature verification, event replay protection, Saudi data residency, and retention requirements.

The local disposable database must be removed after evidence capture. The permanent platform does not accept real surveillance or financial source records through this layer until its legal data admission and external connector gates are independently approved.
