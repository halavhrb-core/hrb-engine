# HRB705 Emergency Evacuation — Final Preservation Status

Date: 2026-08-22

## Canonical code
- Repository: `halavhrb-core/hrb-engine` (private)
- Canonical branch: `hrb-phase3-orchestration`
- Pinned/current canonical SHA: `c289f6fc2de67c588d4e1dcdc856514243f59289`
- Final parity check: canonical branch remained identical to the pinned SHA during evacuation.
- Codex evacuation branch: `codex-emergency-evacuation-20260822`

## Server-only source rescued
- UI Lab rescue branch: `server-rescue-ui-lab-20260822`
  - Rescue SHA: `afbc539e94eb8f844fe27409ee71487f9c798380`
  - 42 staged source/inventory files preserved; generated `node_modules` / `dist` excluded.
- Manus safe rescue branch: `server-rescue-manus-20260822`
  - Rescue SHA: `d986149b852824a12ea767c168964224b20d423d`
  - 3 safe source/manifest files preserved. Runtime-only protected material is preserved in the encrypted runtime bundle, not plaintext Git.

## Off-server encrypted recovery release
Tag: `hrb705-emergency-evacuation-20260822`
Target: `codex-emergency-evacuation-20260822`

Verified encrypted assets:
- `hrb-postgres-20260822.dump.enc` — 360,224 bytes — SHA-256 `e5f613b0168dc852f867247590c2081071d672c8c965f713596ffeed1a2e3156`
- `hrb-runtime-bundle.tar.gz.enc` — 53,015,680 bytes — SHA-256 `d5aec4cbdcca310948a563f793b66c7cbb542b4c261a23b4663b9d048be26759`
- `docker-volumes-snapshot.tar.zst.enc` — 218,950,512 bytes — SHA-256 `2e846b32b5dbbc94b61b4cc28eee2ea35a39147b919ff28d09116626605af796`
- `hrb-server-config.tar.gz.enc` — 2,352 bytes — SHA-256 `21fe12070d16a081a97d4910897cd7bee8e63826effa210ed1a15efd8eede2e2`
- Wrapped recovery secrets and manifests for each encrypted payload are stored beside the assets.
- Total primary encrypted payload: 272,328,768 bytes (excluding small manifests/wrapped-secret files).

Recovery private material is deliberately stored outside GitHub in the connected Google Drive document titled `HRB Emergency RSA Recovery Private Key 2026-08-22`. Never commit it to Git.

## Quantitative HRB705 inventory at evacuation
- Server filesystem: 247,563,916 KB total; 64,879,112 KB used; 170,086,552 KB available (28% used).
- Known HRB application/runtime/data footprint before counting evacuation working copies: approximately 4,466,836 KB (~4.26 GiB) across 216,902 raw files in the enumerated HRB paths and Docker volumes.
- Docker volumes: 1,513,096 KB; 42,538 files; 48 volumes.
- Source files after excluding generated `node_modules` / `dist`:
  - `/opt/hrb-engine`: 6,271
  - Manus export: 1,801
  - UI Lab source: 4,259
  - Total filtered source count across these three trees: 12,331
- n8n workflows: 35; registry snapshot stored at `docs/emergency/N8N_WORKFLOW_REGISTRY_20260822.csv`. n8n is cloud-hosted and therefore independent of HRB705 availability.

## Restore order for Codex/new server
1. Checkout `codex-emergency-evacuation-20260822` and verify all emergency receipts.
2. Fetch the two source rescue branches and compare them against canonical by content/capability; do not blindly merge generated output.
3. Download the private Release assets from `hrb705-emergency-evacuation-20260822`.
4. Retrieve the RSA recovery private material from the separate Google Drive document.
5. RSA-OAEP-SHA256 unwrap the matching secret for each bundle, then decrypt the matching `.enc` payload with AES-256-CBC/PBKDF2.
6. Restore `hrb-postgres-20260822.dump` to a disposable PostgreSQL database first; verify schema/migrations/tests before any production restore.
7. Restore runtime/config assets only after reviewing paths for the new host. Treat the Docker-volume snapshot as archival fallback; the logical PostgreSQL dump is authoritative for the main DB.
8. Run typecheck, full tests, production build, disposable restore/migrations, tenant isolation and auth gates.
9. Only after parity tests classify every retained source may duplicate/legacy files be archived or deleted.

## Preservation decision
`OFF_SERVER_PRESERVATION = PASS` for canonical code, discovered server-only source deltas, primary PostgreSQL logical data, selected runtime/config/object-storage content, and all Docker volume data as an encrypted archival fallback.

This is an evacuation/preservation result. It does not by itself change `REAL_DATA_ADMISSION` or prove Microsoft/Maps application E2E readiness.