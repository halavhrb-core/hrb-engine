# HRB Dual-Path Integration Fabric

Approved scope: accounting, commerce, communications, vision and fleet.
This extends the existing tenant integration center, enterprise permissions, provider registry, native workspaces and immutable audit trail. It creates no parallel business database or external business writes.

## Customer journey

The tenant center starts with business services. Provider names appear inside the selected service. The two primary choices are “اربط الموجود” and “ابدأ من HRB”. A nested “استخدم الموجود وأكمل النواقص من HRB” choice records HYBRID. Saved provider metadata is detected and suggested without claiming an operational connection.

| Service | Existing path | HRB path | Canonical reference event |
| --- | --- | --- | --- |
| Accounting | Existing read-only ERP/export contract | Existing accounting workspace | accounting.invoice.created |
| Commerce | Existing Salla/Zid/POS setup | Existing retail workspace | commerce.order.created |
| Communications | Existing authorized channel setup | Existing CRM workspace | communications.message.received |
| Vision | Existing VMS/ONVIF/sensor setup | Existing browser site-link workspace | vision.observation.recorded |
| Fleet | Existing GPS setup | Existing fleet workspace | vehicle.position.changed |

Internal CRM is not a completed unified messaging inbox. Native vision/fleet setup is not physical DVR/GPS acceptance. Existing ERP metadata is not a completed Daftra adapter, and Salla identity probing is not complete OAuth/synchronization.

## Persistence and authority

The execution choice is stored under tenants.settings.integrationFabric. Provider credentials and all business records remain in their existing stores. Selecting a path does not change modules, permissions, admission, billing, provider credentials or financial records.

The two RPCs are integrations.serviceCenter and integrations.selectServicePath in the existing integrations router. The first is tenant/module/permission scoped; the second also requires integration-manager authority. An opaque UUID, a tenant-row transaction lock, a request digest and immutable audit receipt implement retry protection. Changed payload reuse is rejected; a delayed replay returns its original receipt without replacing a newer choice. Revision conflict prevents stale edits.

Native and hybrid choices require the corresponding existing module and permission. Only these metadata RPCs were added to the exact metadata allowlist; operational data gates remain enforced.

## Adapter contract

fabricAdapters.ts implements strict reference mapping contracts for the five event families. The mapper requires tenant/service/provider scope and a source-proof reference. Both paths generate the same vendor-independent canonical entity identity, while event identity and provenance retain the source. Raw media, tokens, credentials and unknown payload fields are not accepted.

This mapper does not authenticate a vendor, validate a webhook signature, import real customer records, write a financial ledger or dispatch a message. Source authorization, canonical external-ID resolution, durable receiver/ingestion and approved command adapters must connect it to the existing governed mechanisms. Those integrations are requirements, not runtime claims.

## Truthful states

available means a choice is available; configured means the choice was saved. connected requires fresh server-held AUTH_VERIFIED / AUTH_OK_NO_SYNC identity evidence within 24 hours and still states that operation is untested. A legacy ACTIVE label, future timestamp, source alias, portal link, or settings save cannot prove syncing/healthy. Disabled/revoked sources block; failed/rate-limited sources degrade. Operational acceptance remains UNVERIFIED until a separately verified service-specific end-to-end receipt exists.

## Release gate

The existing SSH fallback remains the production implementation. A task-specific release-request path can trigger it once on canonical push. It first reuses disposable Playwright acceptance and waits for exact-commit canonical, tenant/security, Python security and brand gates. It then invokes the existing preserved-checkout deploy script with an exact SHA. Manual workflow dispatch retains its existing interface. No DNS, secret rotation, real-data admission or provider account operation is part of this release.

Physical iPhone/factory survey, measured area/blind spots, DVR history, provider OAuth/synchronization/delivery and GPS device acceptance remain separate gates. Google Maps remains deferred.
