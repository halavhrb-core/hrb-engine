# Sector Template Setup Engine Evidence

**Canonical repository:** `halavhrb-core/hrb-engine`

**Canonical branch:** `hrb-phase3-orchestration`

**Base SHA:** `b16806c2412da4923d38e4229dd0376f4bdbbdb2`

**Execution boundary:** Local source and synthetic validation only. No production, HRB705, SSH, `hrbctl`, browser session, external connector, provider credential, or real data was used.

## Delivered as an extension of the canonical engine

| Capability | Evidence-bound implementation |
|---|---|
| Composable sector templates | Added ten allowlisted templates: Supermarket/Grocery, Spare Parts, Restaurant/Buffet, Workshop, Logistics, General Trading, Services Office, Factory, Farm/Agriculture, and Multi-branch Company. Each composes known HRB modules, role keys, suggested source methods, workflow/report/alert/reconciliation descriptors, and terminology. |
| Supermarket and Spare Parts | First-class templates include retail/POS, purchase, inventory, expiry/cash/margin and OEM/alternative/vehicle compatibility/dead-stock patterns respectively. No external POS, accounting, or customer data is claimed connected. |
| Capability registry | Every canonical `ModuleCode` derives the bounded action set (`VIEW` through `ADMIN`) and controlled scope dimensions (branch, warehouse, department, POS, camera, account, cost center, vehicle, employee group, time window). |
| Resumable setup | Ten tenant-bound progress rows are created idempotently for business identity, accounting, inventory, customers/suppliers, users/employees, POS/cashiers, compliance, vehicles/GPS, cameras, and integrations. |
| Truthful auto-discovery | Source mirror methods emit module suggestions only. They do not enable modules or report an external connection; `appliedAutomatically=false`. Source registration can move a relevant setup step from `NOT_STARTED` to `DISCOVERED`, never to `CONNECTED` or `READY`. |
| Template application | A tenant admin can save a draft before admission. Applying module settings is permitted only through the existing Legal Data Admission Gate and tenant admin/RBAC checks. It updates the current tenant setting in place, retains audit evidence, and does not write business records. |
| Exceptions/reconciliation | The review action reads the existing `intake_batches` and `intake_reconciliation_runs` evidence. It returns actual found/matched/quarantined/pending/failure values and does not fabricate counts. |
| UX | Added a mobile-first RTL guarded `/setup/template` route with template cards, minimum required options, progressive disclosure, persisted step states, source suggestions, and a single review-exceptions action. The activation journey links to it. |

## Validation

| Gate | Result |
|---|---|
| Targeted sector-template, onboarding, enterprise guard, UI, and sector contract tests | PASS — 34 tests |
| TypeScript | PASS |
| Full Vitest suite | PASS — 538 passed, 79 explicit database skips, 0 failures |
| Local production bundle | PASS |
| PostgreSQL-only contract | PASS — 0 violations |
| `git diff --check` | PASS |
| Real-data writes | `0` |

## External and data-admission boundary

The implementation does not assert or perform a Google/Microsoft/Apple/Mobile identity login, commercial-register lookup, document extraction, accounting/POS/GPS/camera/NVR/bank/customer-system integration, insurer integration, external write-back, real data acceptance, legal certification, or production deployment. Each remains an independent external or operational gate. Universal entity records remain in the existing `staging_only` contract path until a dedicated allowlisted canonical writer and synthetic database evidence are added.

```text
SECTOR_TEMPLATE_ENGINE=PASS
SUPERMARKET_TEMPLATE=PASS
SPARE_PARTS_TEMPLATE=PASS
SETUP_PROGRESS=PASS
ONBOARDING_RESUMABLE=PASS
NO_DUPLICATE_DATA_ENTRY=PASS
PROGRESSIVE_DISCLOSURE=PASS
MOBILE_ONBOARDING=PASS
RTL_ONBOARDING=PASS
ACCESSIBILITY=PASS
FAILURE_RECOVERY=PASS
RECONCILIATION_FLOW=PASS
NO_PARALLEL_PLATFORM=YES
REAL_DATA_WRITES=0
```
