# HRB Emergency Evacuation Handoff — 2026-08-22

## Emergency objective
Preserve every recoverable HRB asset outside HRB705 before any billing-related server interruption, then reconcile, deduplicate, clean names/paths, and establish one canonical Codex working tree.

## Pinned code snapshot
- Repository: `halavhrb-core/hrb-engine`
- Canonical source branch at evacuation start: `hrb-phase3-orchestration`
- Pinned source SHA: `c289f6fc2de67c588d4e1dcdc856514243f59289`
- Emergency Codex branch: `codex-emergency-evacuation-20260822`
- The emergency branch was created directly from the pinned canonical source SHA.

## Current safety state
- Git-tracked code at the pinned SHA is already off-server in private GitHub.
- All pre-existing GitHub branches remain preserved; do not delete any branch during evacuation.
- Previous `handoff/server-transfer-status-20260822` is NOT proof of transfer completion: its recorded attempts returned exit codes 128 and 65.
- No destructive cleanup is authorized during evacuation.

## Assets still requiring off-server preservation
1. Any server-only untracked source/config files that are not generated dependencies or secrets.
2. PostgreSQL logical backups for HRB databases.
3. Object-storage inventory and, if not already external, object-storage backup.
4. n8n workflow definitions/history needed for HRB operation (35 workflows were visible at evacuation start: 10 active, 25 inactive).
5. Runtime/service topology and compose/systemd definitions required to reproduce the platform.
6. Provenance manifest: source path, file count, bytes, SHA-256, classification, destination.
7. Rename/alias map for historical names, sectors, routes, services, workflows and directories.

## Known historical server paths (must be re-measured; old sizes are not final evidence)
- `/opt/hrb-manus-export-20260726T221551Z`
- `/opt/hrb-ui-lab`
- `/opt/hrb-stack`
- `/opt/hrb-python-venv`
- `/opt/hrb-backups`
- `/opt/hrb-transfer`
- `/opt/platform`
- `/opt/hrb-control`
- `/opt/hrb-source`
- `/root/ai_production_app`
- `/var/www/*` HRB/business sites

## Quantity gates
For every source set record:
- physical file count and bytes
- canonical file count and bytes
- transferred bytes
- deduplicated bytes
- deliberately excluded generated/cache/dependency bytes
- backup/runtime-data bytes
- missing file count
- hash mismatch count

Evacuation cannot be declared complete unless:
`UNCLASSIFIED=0`, `UNACCOUNTED_FILES=0`, `MISSING_CANONICAL_FILES=0`, `HASH_MISMATCH=0`, `UNMAPPED_RENAMES=0`, `UNEXPLAINED_SIZE_DELTA=0`.

## Reconciliation rules
- A different filename is not proof of unique functionality.
- Same-content files are deduplicated by SHA-256 while provenance is retained.
- Generated directories (`node_modules`, caches, build caches) are inventory-only unless they contain unique unreproducible assets.
- Secrets, credentials, `.env` values and production tokens must never be committed to GitHub. Preserve only key names/presence and recovery instructions; secret values move through a secret store or protected non-Git backup channel.
- Database/customer/runtime data must not be mixed into the code tree as plaintext.
- No source is deleted until an independent restore/parity test has succeeded.

## Post-evacuation Codex tasks
1. Re-fetch this branch and verify HEAD/provenance.
2. Import only classified unique server-only source artifacts.
3. Build `SERVER_SOURCE_MANIFEST`, `RENAME_MAP`, `STOPPAGE_LEDGER`, `TRANSFER_LEDGER` and `HASH_PARITY_REPORT`.
4. Reconcile every historical branch/source against the canonical runtime.
5. Run typecheck, full tests, production build and disposable PostgreSQL restore/migrations.
6. Do not open real-data admission merely because evacuation succeeded; application gates remain separate.

## Emergency rule
Evacuation/preservation takes precedence over refactoring. First make an independently restorable copy; then clean and consolidate.