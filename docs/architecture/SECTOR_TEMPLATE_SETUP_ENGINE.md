# Sector Template Setup Engine

## Canonical boundary

This extension remains inside `halavhrb-core/hrb-engine` on `hrb-phase3-orchestration`. It reuses the existing tenant record and its `enterprise.enabledModules` setting, the Legal Data Admission Gate, `business_onboarding_audit_log`, `source_mirror_connections`, and `intake_*` / reconciliation pipeline. It introduces no second platform, repository, database, domain, onboarding store, or ingestion engine.

## Composition model

A configuration is a composition, not a cloned application:

```text
sector template + business size + branch model + warehouse model +
POS + accounting + delivery + fleet + HR + compliance
→ tenant module proposal + role-template proposal + setup-step plan
```

The registry is code-owned and allowlisted. A template contains only known `ModuleCode` values, role-template keys, source methods, terminology/default descriptors, and reconciliation intents. It cannot execute arbitrary code or directly write operating records.

| Template | Intended module proposal |
|---|---|
| `SUPERMARKET_GROCERY` | retail, inventory, purchasing, accounting, locations, reports, alerts, integrations |
| `SPARE_PARTS` | inventory, purchasing, maintenance, logistics, accounting, locations, reports, alerts, integrations |
| `RESTAURANT_BUFFET` | retail, inventory, purchasing, accounting, locations, reports, alerts |
| `WORKSHOP` | maintenance, inventory, purchasing, accounting, logistics, locations, reports |
| `LOGISTICS` | logistics, locations, accounting, integrations, reports, alerts |
| `GENERAL_TRADING` | crm, purchasing, inventory, accounting, reports, alerts |
| `SERVICES_OFFICE` | office_services, crm, accounting, documents, reports |
| `FACTORY` | manufacturing, inventory, purchasing, accounting, locations, reports |
| `FARM_AGRICULTURE` | agriculture, inventory, purchasing, accounting, locations, reports |
| `MULTI_BRANCH_COMPANY` | locations, inventory, accounting, hr, reports, alerts |

## Setup progress

The persisted tenant progress plan uses these ten ordered steps:

1. `BUSINESS_IDENTITY`
2. `ACCOUNTING`
3. `INVENTORY`
4. `CUSTOMERS_SUPPLIERS`
5. `USERS_EMPLOYEES`
6. `POS_CASHIERS`
7. `LICENSES_COMPLIANCE`
8. `VEHICLES_GPS`
9. `CAMERAS`
10. `EXTERNAL_INTEGRATIONS`

A step has only `NOT_STARTED`, `DISCOVERED`, `CONNECTED`, `SNAPSHOT_COMPLETE`, `MAPPED`, `VALIDATED`, `RECONCILED`, `READY`, or `NEEDS_ATTENTION`. The browser cannot mark a source `CONNECTED` or a step `READY`: source snapshots, reconciliation evidence, and server-side approval determine those transitions. The plan can be resumed because rows are tenant-bound and idempotently upserted.

## Data discovery and exception review

Source mirror registration stays read-only. The summary derives counts and state from the existing `source_mirror_connections`, `intake_batches`, `intake_staging_records`, and `intake_reconciliation_runs` records. It reports `FOUND`, `MATCHED`, `DUPLICATE`, `MISSING`, `UNMAPPED`, and `NEEDS_REVIEW` without inventing metrics. `REVIEW EXCEPTIONS` is shown only when an actual batch exposes variance or quarantined rows.

## Authority boundaries

Template proposal and plan persistence are tenant-admin configuration actions. Applying a module proposal or writing a business-profile/data record requires the existing Legal Data Admission Gate plus tenant admin and RBAC. No template can make a tenant platform owner, bypass admission, enable write-back, or cause an external connector to appear configured.

## Sector patterns

The Supermarket/Grocery and Spare Parts templates are first-class registry entries. They name the expected entity and workflow patterns, source-method suggestions, role keys, reports, alerts, reconciliation rules, and safe module defaults. The requested retail/POS, purchasing, inventory, compliance, GPS, and camera fields are represented in the universal staging contracts; they remain `staging_only` until dedicated allowlisted canonical writers are separately implemented and tested.

## Completion boundary

This engine proves composition, tenant isolation, resumption, truthful UI, source metadata, exception summaries, progressive disclosure, and synthetic test coverage. It does not claim a live commercial-register, external identity, accounting/POS/GPS/camera/bank/customer connector, external data extraction, real data acceptance, external write-back, or production deployment.
