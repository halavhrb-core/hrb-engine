# HRB real-data admission gate — 2026-08-24

This checkpoint records evidence only. It does not authorize or perform a real-data
transfer.

## Canonical source

- Repository: `halavhrb-core/hrb-engine`
- Branch: `hrb-phase3-orchestration`
- Session opening SHA: `275c14b17df0680144004b4d69f6725c158af7f7`
- Security and isolation repair SHA: `07bc0bbf2d4367a685d5f8cd7cc425da3f216aab`
- Historical report SHA `c73a54ed2ed8cf0e399a0c36949d0e73e895abcc` was superseded by newer canonical commits.

## Exact-source local evidence

- TypeScript: PASS (`pnpm check`).
- Production build: PASS (Vite client, server bundle, and Smart Edge bundle).
- Node tests without a local PostgreSQL service: 62 files passed, 21 DB files skipped;
  478 tests passed and 78 DB-dependent tests skipped.
- Python: 123 tests and 40 subtests passed; the one database-connection test could not
  run because this workspace has no PostgreSQL service.
- Python compile, Ruff, Bandit, and `pip-audit -r requirements.txt`: PASS; no known
  dependency vulnerabilities were reported.
- Script tests: 17/17 PASS.
- Tracked secret/environment scan: PASS; tracked runtime secret files and the historical
  secret-bearing artifacts found during the audit were removed.

The skipped database cases are not counted as a complete regression pass. The canonical
deployment gate must run the full suite against a disposable restored PostgreSQL database.

## Repairs in `07bc0bbf`

- Removed browser bearer-token persistence and standardized the authenticated session on
  the server-held HttpOnly cookie.
- Redacted token/secret-shaped values from auth and audit logging.
- Enforced tenant-bound system-admin reads and mutations, including storage keys and DLQ
  IDs; removed unauthenticated storage proxying.
- Made ingestion apply and rollback transactional and rejected cross-tenant foreign IDs.
- Added migration `0036_tenant_scope_system_admin.sql` for tenant-composite uniqueness.
- Added real PostgreSQL cross-tenant tests and a CI backup/disposable-restore gate.
- Replaced synthetic operational success claims with explicit `not_configured` or
  `not_evaluated` states.

## Live and external evidence

- At this checkpoint, `https://hrb.it.com/`, `/login`, `/api/version`, and the protected
  API probe returned `502 Bad Gateway` with connection refused. Runtime recovery is not
  claimed.
- The canonical n8n deploy workflow was republished and safe executions `27612` and
  `27614` were requested. The execution-read connector is unavailable and no new deploy
  receipt had appeared when this checkpoint was written.
- Microsoft and Google Maps are configured in code but their staged identifiers are
  malformed. Interactive Microsoft OAuth and Google Maps E2E therefore remain blocked on
  exact owner-managed external configuration.
- Previous production evidence reported NATS TCP reachability but an unhealthy container
  and no authenticated monitoring endpoint. Current NATS health is not carried forward.

## Owner and renter semantic gate

The platform's existing `owner` concept is the global platform owner, and its `tenant`
concept is a SaaS organization. Migration 0025 governs owner data-admission drafts; it
does not define landlord/renter records. The current canonical schema has no coherent
Property/Unit/Lease/Landlord/Renter domain. Therefore:

`MISSING_REQUIRED_DOMAIN=OWNER_RENTER_PROPERTY_LEASE_MODEL`

No real-estate tables were invented and no real owner or renter data was entered. A scoped
domain decision and the smallest reviewed schema/API/UI addition are required before the
owner/renter synthetic E2E can exist.

## Admission decision at this checkpoint

```text
PRODUCTION_CANDIDATE_READY=BLOCKED
REAL_DATA_ADMISSION_READY=BLOCKED
REAL_DATA_ADMISSION=CLOSED
REAL_DATA_WRITES=0
```

