# Owner Real-Data Admission — Canonical HRB Integration

## Source package

- Package: `hrb-owner-admission-p0.tgz`
- SHA-256: `fdc54fe170ce4f25218e0e6c19575d7116dfa1f5b1c667a5202229ad56bb40c4`
- Package tests reported before repository integration: 37/37
- Package live DB tests: 0/0
- Original package state: `OWNER_REAL_DATA_ADMISSION=BLOCKED`

The package is a reference implementation, not a drop-in patch. Its migration assumes UUID tenant/user identifiers and introduces its own session/audit tables. The canonical HRB repository uses `varchar(64)` tenant keys, integer user IDs, signed sessions, and `audit_trail`. Copying the templates verbatim would create parallel identity and audit contracts.

## Canonical placement

| Package capability | Canonical HRB placement | Integration decision |
|---|---|---|
| legal admission record | `owner_data_admissions` in `drizzle/0025_owner_real_data_admission.sql` | Adapted to varchar tenant + integer user IDs |
| owner draft persistence | `owner_onboarding_drafts` + `server/routers/ownerAdmission.ts` | Server is source of truth; optimistic versioning |
| owner auth | existing signed session + `PLATFORM_OWNER_USER_IDS` | Reused; no duplicate owner session table |
| tenant binding | `tenantProcedure` / `resolveTenantId()` | tenant comes only from verified server context |
| admission middleware | `ownerAdmissionProcedure(purpose)` | Fail-closed per read/write/submit purpose |
| audit chain | existing `audit_trail.hash_chain` | Reused; no parallel audit table |
| platform-owner grant | `ownerAdmission.grantSelf` / `grantUser` | Explicit platform-owner boundary |
| client hookup | `OnboardingWizardV56.tsx` | Server load/save/submit; no localStorage source of truth |
| live PostgreSQL gate | `server/owner-admission.integration.test.ts` | Runs against canonical PostgreSQL fixture |
| CI | `.github/workflows/hrb-canonical-ci.yml` | Explicit live owner-admission test + full suite/build |

## Data path

1. Authenticated identity is resolved by the existing signed-session path.
2. Tenant scope is resolved server-side; onboarding write inputs contain no tenant selector.
3. An active `owner_data_admissions` row must include the requested purpose.
4. Draft reads/writes are constrained by `(tenant_id, actor_id, section_key)`.
5. Draft writes use optimistic versions and submitted sections are immutable through this route.
6. Every admitted read/write/submit appends a tenant-scoped canonical hash-chain audit event.
7. The browser holds only transient form state; persisted truth is PostgreSQL.

## Original gates mapped to canonical repository

- G-M1 middleware wiring: implemented for the owner-onboarding real-data surface through `ownerAdmissionProcedure`.
- G-M2 no body/query tenantId: implemented for owner real-data procedures; `grantUser.tenantId` is a separate explicit cross-tenant platform-owner administrative operation.
- G-M3 migration live apply: covered by canonical DB provisioning + the CI PostgreSQL service; evidence requires a green CI execution.
- G-M4 PostgreSQL client binding: implemented through canonical Drizzle/node-postgres `getDb()`.
- G-M5 remove localStorage-only draft: implemented; onboarding persistence is server-side.
- G-M6 env vars: reuses canonical `PLATFORM_OWNER_USER_IDS`; optional `HRB_ADMISSION_DEFAULT_TTL_HOURS` defaults safely to 24 hours and is capped at 168.
- G-M7 live DB tests: test is implemented and must run green in CI before READY is declared.
- G-M8 CI gate: implemented explicitly in HRB Canonical CI.
- G-M9 client hookup: implemented in `OnboardingWizardV56.tsx` with load, debounced/blur save, visible saving state, and submit.
- G-M10 audit chain: implemented using the existing canonical `audit_trail.hash_chain` algorithm and tenant advisory transaction lock.

## Readiness rule

Do **not** change `OWNER_REAL_DATA_ADMISSION` to READY, merge to the canonical deployment branch, or deploy this change solely because the source package reported 37/37 in-memory tests. READY requires a green repository typecheck, live PostgreSQL owner-admission gate, full tests, production build, and deployment evidence for the exact merged SHA.
