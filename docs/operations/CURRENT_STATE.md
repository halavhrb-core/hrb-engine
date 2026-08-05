# Current state

Updated: 2026-08-05T18:03:38Z

## Verified
- P0 tenant/AI/integrations remediation deployed at `d9809177cc4b4b8b1f26c2aa916db96184cfa84c`; migration, DB smoke and public health passed.
- Canonical deployed code SHA: `d9809177cc4b4b8b1f26c2aa916db96184cfa84c`.
- `hrb-platform` and `hrb-frontend` are active; local frontend, local backend, and https://hrb.it.com return HTTP 200.
- Production backend runs `/opt/hrb-engine-current/dist/index.js`, not the legacy Manus export.
- Runtime database is PostgreSQL 15.18 on HRB705; MySQL/TiDB is not used by the canonical runtime.
- Canonical reconciliation is applied: 42 public tables, 38 required target tables, no missing target tables, and one migration audit record.
- Key production business tables contain zero rows. No fake vehicles, shipments, customers, employees, invoices, AI providers, API keys, files, or voice transcripts are present.
- Public API smoke passed for dashboard, shipments, vehicles, customers, employees, spare parts, invoices, and trips; all returned HTTP 200 without SQL or secret leakage.
- Error responses use Arabic safe messages and correlation IDs; stack traces and SQL are hidden from clients.
- Source inventory: 136 UI pages, 15 server routers, 42 database tables, 4 test files, and 7 SQL migrations.
- Rollback reference for the current backend deployment: `/opt/hrb-engine-releases/44c057b2015298b97b2201017030310a61467f4d`.

## Readiness
- Overall evidence-weighted commercial readiness: **67/100**.
- Completed foundation: canonical runtime, PostgreSQL, canonical schema, safe error handling, and eight core public read APIs.
- The old 86% figure is superseded because it was not evidence-based.

## Active gaps
- AI/integrations SQL and fixed tenant values are corrected; real external provider health remains unverified.
- API keys use SHA-256 hashing and provider keys have an AES-256-GCM path; production encryption-key configuration and real connection tests remain.
- Voice/file/image flows still depend partly on Manus storage/Forge and are not persisted end to end through the canonical media tables.
- AI and integrations derive tenant from the authenticated user; remaining routers and cross-tenant tests are incomplete.
- Microsoft OAuth implementation exists, but live callback/login/logout/audit E2E is not verified.
- NATS is running but unhealthy; `hrb-ui-lab` remains a legacy activating service.
- GitHub Actions still fails before jobs start; only four test files exist and pressure/security/recovery/mobile E2E are incomplete.
- Old MySQL migrations and historical runtime worktrees are `CANDIDATE_REMOVAL` only; no final deletion is authorized.

## Next execution order
1. Repair AI/integrations SQL, tenant context, encrypted API keys, and real provider health.
2. Replace Forge/Manus media dependency with HRB storage and complete voice/file/translation persistence.
3. Enforce tenant isolation/RBAC and run negative isolation tests.
4. Restore NATS health and consolidate legacy runtime candidates after retention evidence.
5. Verify Microsoft OAuth, accounting/tax, documents/approvals, mobile/PWA, backup/restore and pilot workflows end to end.
6. Resolve GitHub Actions startup, expand tests, and run load/security/recovery gates before commercial launch.

## Evidence
- Deployment and API fix: https://github.com/halavhrb-core/hrb-engine/commit/d35053288ef56ccec727d21ec595e9ad7af7bbdb
- PostgreSQL reconciliation: https://github.com/halavhrb-core/hrb-engine/commit/44c057b2015298b97b2201017030310a61467f4d
- Final API verification: https://github.com/halavhrb-core/hrb-engine/pull/7#issuecomment-5194404560
- Final readiness matrix: https://github.com/halavhrb-core/hrb-engine/pull/7#issuecomment-5194365290
- Detailed report: `docs/operations/PLATFORM_READINESS_REPORT.md`
