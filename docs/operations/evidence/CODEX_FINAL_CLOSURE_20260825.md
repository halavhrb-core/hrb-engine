# Codex final closure evidence — 2026-08-25

Canonical repository: `halavhrb-core/hrb-engine`  
Canonical branch: `hrb-phase3-orchestration`  
Opening canonical HEAD: `b69b4d029804a46d16fea9b7b3046afa46d81ec4`

## Scope

This checkpoint requests the repository-owned disposable PostgreSQL closure gates. It does not use HRB705, SSH, hrbctl, production, or real customer data.

`REAL_DATA_WRITES=0`

## Local evidence before CI request

- Canonical source materialized from GitHub Git objects at the opening HEAD; Git working tree clean and `git fsck --full` passed.
- `node --test scripts/verify-workflow-startup.test.mjs`: PASS (9/9).
- `node scripts/verify-workflow-startup.mjs`: PASS (11 workflow definitions).
- `node --test scripts/verify-postgresql-contract.test.mjs`: PASS (4/4).
- `node scripts/verify-postgresql-contract.mjs`: PASS (0 violations).
- `node scripts/normalize-hrb-branding.mjs --check`: PASS.
- `bash -n scripts/provision-test-database.sh`: PASS.
- `bash -n ops/hrb705-host-readonly-probe.sh`: PASS.
- Local dependency installation was not treated as a test result because the Codex sandbox denied the package-network request.
- Local PostgreSQL execution was not claimed because this sandbox has no `psql`, PostgreSQL server, Docker, or Podman.

## Required repository-owned CI gates

The canonical workflow `.github/workflows/hrb-canonical-ci.yml` must prove on PostgreSQL 16:

1. Full schema provisioning/migrations on the disposable service database.
2. Typecheck.
3. Owner admission integration.
4. Synthetic Owner → Property → Unit → Renter → Lease → read-back → isolation → reconciliation → rollback.
5. Full Vitest suite.
6. Backup and restore into a separate disposable database, followed by Owner and Owner/Renter integration tests on the restored database.
7. Production build.

No gate is marked PASS here until GitHub Actions exposes a completed successful receipt.
