# SOURCE REFERENCE — hrb-linear-recovery.sh

Original File Library ID: `file_00000000c94882109f90dea9a6f9c2c7`
Original filename: `hrb-linear-recovery.sh`

The exact canonical script already exists in this repository at:

`scripts/hrb-linear-recovery.sh`

Do **not** create a second operational implementation. Read and use the canonical script.

## Safety contract from the source
- Does not deploy production.
- Does not restart production services.
- Does not migrate production.
- Never prints secret values.
- Resolves project root from the script, not caller CWD.
- Serializes concurrent runs with `flock`.
- Backup/restore fail closed when explicit safety inputs are missing.
- Portable bundle contains committed source only and removes runtime `.env` files.

## Canonical branch default
`hrb-phase3-orchestration`

## Supported actions
- `preflight`
- `verify`
- `backup <directory>`
- `restore-test <dump> <db>` where db must be `hrb_restore_*` and `HRB_RESTORE_CONFIRM=DISPOSABLE`
- `readiness`
- `bundle <directory>`

## Key behavior
`verify` runs check/tests/build plus production-env-loading and HRB705 readonly-readiness contract tests.

`backup` requires `HRB_BACKUP_DATABASE_URL` and calls the canonical PostgreSQL backup helper.

`restore-test` only restores to a disposable `hrb_restore_*` database and requires explicit `DISPOSABLE` confirmation.

`bundle` produces a committed-source tarball and SHA256 manifest without runtime secrets or production DB data.

## Agent instruction
Codex/Manus/n8n should reference the existing `scripts/hrb-linear-recovery.sh` rather than duplicating its logic. Any current live-runtime decision still requires fresh HRB705 evidence.
