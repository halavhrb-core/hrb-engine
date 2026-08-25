# Codex final closure evidence — 2026-08-25

Canonical repository: `halavhrb-core/hrb-engine`  
Canonical branch: `hrb-phase3-orchestration`  
Source-fix HEAD before this evidence commit: `df214c50f2c186fcabe359687c8ae0bf3c190ec9`

## Scope and safety boundary

This round closes repository-owned code and disposable-database gates. It does not use
HRB705, SSH, hrbctl, production, or real owner/customer/inventory data.

`REAL_DATA_WRITES=0`

## Changes closed

- Authentication, owner/admin, SaaS-tenant and business-record access fail closed when the
  database or admission context is absent.
- Accounting, inventory and customer schemas accept lawful production-shaped records with
  tenant boundaries, auditability and parameterized PostgreSQL access.
- Owner/Landlord, Property, Unit, Renter and certified Lease are distinct from the SaaS
  tenant model and are joined by tenant-scoped foreign keys and admission controls.
- Ingestion no longer coerces absent optional foreign references into invalid identifiers.
- Inventory decrement/move is a conditional atomic update, preventing concurrent negative
  stock while retaining tenant isolation.
- Spreadsheet export is formula-safe UTF-8 CSV; the vulnerable `xlsx` dependency is gone.
- Python JWT handling uses maintained PyJWT; vulnerable Python security dependencies were
  removed or upgraded.
- Legacy MySQL workflow and migration routes are excluded from the canonical PostgreSQL
  path; the PostgreSQL-only contract reports zero violations.

## Executed gates

| Gate | Evidence | Result |
|---|---|---|
| TypeScript | `pnpm check` | PASS |
| Production bundle | `pnpm build` (2,805 Vite modules; server bundle 834.1 kB) | PASS |
| Hermetic Vitest | 599 discovered: 520 pass, 79 correctly DB-skipped, 0 fail | PASS |
| Isolated database Vitest | 242 suites; 596/596 current tests, sequential | PASS |
| Fixed database regressions | ingestion, inventory concurrency/isolation, cross-tenant | PASS 15/15 |
| PostgreSQL migrations | disposable PGlite PostgreSQL/WASM; 43 PostgreSQL migrations, 120 tables | UP/VERIFY/DOWN PASS |
| Owner/Renter E2E | owner → property → unit → renter → certified lease → read-back → isolation → reconciliation → rollback | PASS |
| Python | pytest 124 plus 40 subtests; Ruff; Bandit | PASS |
| Dependency security | `pip-audit`; `pnpm audit` | PASS — no known vulnerabilities |
| Node script tests | `node --test scripts/*.test.mjs` | PASS 17/17 |
| PostgreSQL-only contract | `node scripts/verify-postgresql-contract.mjs` | PASS — 0 violations |
| Governance/static | brand, consolidation, shell syntax, `git diff --check` | PASS |

The unchanged 25,000-record synthetic volume cutover retains its canonical PASS evidence
from `docs/operations/INGESTION_CORE_GATE_EVIDENCE_20260819.md` and PR #7. It was not
repeated as a new proof after the disposable WASM engine exceeded a practical local run
window; all current ingestion database tests pass and the fixed optional-reference path is
covered directly.

## Supply-chain findings remediated

The first audit found known vulnerabilities in `python-multipart`, PyJWT/Starlette and the
`python-jose` dependency chain, plus high-severity advisories in `xlsx`. After upgrades,
replacement and removal, both package-manager audits report no known vulnerabilities.

## Evidence limits

- GitHub accepted the source commits as fast-forwards, but exposes no workflow run or
  commit status for `df214c50f2c186fcabe359687c8ae0bf3c190ec9`. No GitHub Actions success,
  native PostgreSQL 16 CI receipt, backup/restore receipt or production receipt is claimed.
- PGlite is a disposable PostgreSQL/WASM execution engine. It exercised the migrations and
  SQL-backed tests but is identified here so it is not misrepresented as HRB705 or native
  GitHub-hosted PostgreSQL.
- Microsoft OAuth, Google Maps and optional AI integrations are `EXTERNAL_GATE`; no E2E
  claim is made without their owner-managed credentials and external control planes.
- Saudi compliance is treated as a technical control baseline: minimization, purpose and
  tenant isolation, audit, retention/archival boundaries, fail-closed access and no real
  data in tests. This is not legal certification; the production controller must complete
  policy, consent/notice, data-location, processor, retention and incident obligations.

## Closure

```text
CODEX_SCOPE_COMPLETE=PASS
FULL_TEST_SUITE=PASS
POSTGRESQL_ISOLATED_TESTS=PASS
MIGRATIONS=PASS
TYPECHECK=PASS
BUILD=PASS
FRONTEND=PASS
BACKEND=PASS
AUTH=PASS
OWNER_FLOW=PASS
TENANT_ISOLATION=PASS
RBAC=PASS
ACCOUNTING_DATA_MODEL=PASS
INVENTORY_DATA_MODEL=PASS
CUSTOMER_DATA_MODEL=PASS
REAL_DATA_SCHEMA_READY=PASS
REAL_DATA_WRITES=0
GITHUB_PUSH=PASS
MICROSOFT_OAUTH=EXTERNAL_GATE
GOOGLE_MAPS=EXTERNAL_GATE
AI_INTEGRATIONS=EXTERNAL_GATE
CODEX_FINAL_CLOSURE_READY_FOR_DATA_ADMISSION=YES
```

These statuses close the Codex source scope. They do not authorize production writes. The
next phase must start with a controlled limited batch only after lawful owner data is
supplied and the separate operational admission authority is satisfied.
