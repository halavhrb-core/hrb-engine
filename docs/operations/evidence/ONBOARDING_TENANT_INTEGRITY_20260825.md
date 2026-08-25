# Onboarding tenant integrity and pnpm policy evidence — 2026-08-25

## Scope

- Canonical repository: `halavhrb-core/hrb-engine`
- Canonical branch: `hrb-phase3-orchestration`
- Reviewed base: `44daefb6754f53b23051070b24a5691010ad12ba`
- Source repair: `e7299846540d51cb4d6d51b057241965feacfa23`
- Production, HRB705, SSH, `hrbctl`, external connectors, and real business data were not used.

This gate reviewed the sector-template/onboarding work already present at the base SHA. It did not rebuild or duplicate that work.

## Supplied evidence verified

The supplied sector-template evidence reported 34/34 targeted tests, 538 full-suite passes with 79 explicit database skips, successful typecheck/build, and zero PostgreSQL-contract violations. The two supplied three-page PDFs were rendered and visually inspected; both were readable without clipping or overlap. Their claims remain scoped to source/local verification and truthful staging/read-only boundaries.

Artifact SHA-256 values:

- `hrb_sector_template_targeted.log`: `9d4bf91fda22ca2069e209ff11b9ba1b9ed45aea4808bbc78ce500e1fb5d614c`
- `hrb_sector_template_full_gates.log`: `502912ddbe9321741c508f2c21625a5b5a8a5d053a7cb2f9b18115a0338ef6e0`
- `Sector Template Setup Engine Evidence.pdf`: `a22486548467031e6f9b14e8baf8527c553f8422bfa4ff06d8a628f3fb2f86e2`
- `Sector Template Setup Engine.pdf`: `7a218f4e0ea431fd85873e5609331b4f9a155da598e1ec8efd756492b7fc85f1`

## Gaps closed

1. Migrations `0039` and `0040` scoped rows by `tenant_id` in application queries but did not bind the new onboarding/template tables to canonical tenants at the database layer. Actor references and setup evidence could therefore lack database-enforced same-tenant integrity.
2. `patchedDependencies` and `overrides` were stored under `package.json#pnpm`. The available pnpm emitted an ignored-configuration warning; project settings now live in root `pnpm-workspace.yaml`, where current pnpm reads them.

Migration `0041_onboarding_tenant_integrity.sql` now adds:

- canonical tenant foreign keys for all nine new onboarding/template tables;
- composite `(tenant_id, user_id)` actor foreign keys;
- same-tenant source-mirror and intake-batch evidence foreign keys;
- supporting unique indexes, with idempotent constraint creation.

## Independent verification after repair

| Gate | Result |
|---|---|
| Static integrity contracts | PASS — 3/3 |
| PostgreSQL tenant-integrity tests | PASS — 4/4 |
| Disposable PGlite PostgreSQL gate | PASS — 46 migrations, 7 explicit legacy-MySQL skips, 129 tables, UP/VERIFY/DOWN |
| Orphan tenant rejection | PASS |
| Cross-tenant actor rejection | PASS |
| Two-tenant resumable ten-step plan and isolated read-back | PASS |
| Cross-tenant source-evidence rejection | PASS |
| TypeScript | PASS |
| Hermetic regression for the materialized repair scope | PASS — 523 passed, 83 explicit DB skips, 0 failed |
| Production build | PASS — 2,805 Vite modules; server bundle 834.1 kB |
| PostgreSQL-only contract | PASS — 0 violations |
| Frozen lockfile and supply-chain policy | PASS — 850 lock entries; no lockfile change |
| Real-data writes | 0 |

The regression count above is the locally materialized Codex repair scope; it is not combined with or substituted for the 538/79 sector-template count at the reviewed GitHub base. A fresh install with the exact `packageManager`-pinned pnpm 10.4.1 was not claimed because that tool version could not be materialized in this sandbox. The frozen lockfile was validated with the available pnpm 11.19.0 while package-manager auto-download was disabled.

## Result

`ONBOARDING_TENANT_INTEGRITY=PASS`

`PNPM_POLICY_LOCATION=PASS`

`SECTOR_TEMPLATE_ENGINE=PASS_SOURCE_AND_ISOLATED_DB`

`REAL_DATA_WRITES=0`

External accounting/POS/GPS/camera/customer-system connectors and universal canonical writers remain explicitly read-only or staging-only until separately configured and evidenced. No production or real-data admission claim is made by this gate.
