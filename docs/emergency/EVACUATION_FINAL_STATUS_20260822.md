# HRB705 Emergency Evacuation — Final Preservation Status

Date: 2026-08-22

## Canonical code
- Repository: `halavhrb-core/hrb-engine` (private)
- Canonical branch: `hrb-phase3-orchestration`
- Pinned/current canonical SHA at evacuation: `c289f6fc2de67c588d4e1dcdc856514243f59289`
- Canonical parity was rechecked during evacuation and remained identical to the pinned SHA.
- Codex evacuation branch: `codex-emergency-evacuation-20260822`
- P0 handoff issue: #26.

## Server-only source rescued into Git branches
- UI Lab rescue branch: `server-rescue-ui-lab-20260822`
  - Rescue SHA: `afbc539e94eb8f844fe27409ee71487f9c798380`
  - 42 staged source/inventory files preserved; generated `node_modules` / `dist` excluded.
- Manus safe rescue branch: `server-rescue-manus-20260822`
  - Rescue SHA: `d986149b852824a12ea767c168964224b20d423d`
  - 3 safe source/manifest files preserved. Protected runtime-only material is preserved only inside encrypted bundles, not plaintext Git.

## Off-server encrypted recovery release
Tag: `hrb705-emergency-evacuation-20260822`
Target: `codex-emergency-evacuation-20260822`

Verified primary encrypted payloads:
- `hrb-postgres-20260822.dump.enc` — 360,224 bytes — SHA-256 `e5f613b0168dc852f867247590c2081071d672c8c965f713596ffeed1a2e3156`
- `hrb-runtime-bundle.tar.gz.enc` — 53,015,680 bytes — SHA-256 `d5aec4cbdcca310948a563f793b66c7cbb542b4c261a23b4663b9d048be26759`
- `docker-volumes-snapshot.tar.zst.enc` — 218,950,512 bytes — SHA-256 `2e846b32b5dbbc94b61b4cc28eee2ea35a39147b919ff28d09116626605af796`
- `hrb-server-config.tar.gz.enc` — 2,352 bytes — SHA-256 `21fe12070d16a081a97d4910897cd7bee8e63826effa210ed1a15efd8eede2e2`
- `root-residual.tar.zst.enc` — 597,787,120 bytes — SHA-256 `cd0f3f9b7fd504e419333866024979b7d76599a148af5b3cfda2de677b33fc58`
- `opt-residual-source.tar.zst.enc` — 280,370,416 bytes — SHA-256 `6afa25037091571340e2baf5849d977034e6cb959a951c2a3292051baa4cf0ec`
- `release-exceptions-filtered-source.tar.zst.enc` — 25,799,952 bytes — SHA-256 `356d3ceaa378dd363bebfea00944d38009a658649cf63e55ff7f09d207a95292`

Total verified primary encrypted payload above: **1,176,286,256 bytes** (~1.095 GiB), excluding small manifests and RSA-wrapped secret blobs.

Every encrypted bundle uses a separate random symmetric secret wrapped with RSA-OAEP-SHA256. The RSA recovery private material is deliberately stored outside GitHub in the connected Google Drive document titled `HRB Emergency RSA Recovery Private Key 2026-08-22`, under the emergency evacuation Drive folder. The earlier symmetric-key test document was renamed `UNUSED` and is not part of recovery.

## Quantitative HRB705 inventory
At the recorded final quantity pass:
- Server filesystem: 247,563,916 KB total; 64,879,112 KB used; 170,086,552 KB available (28% used).
- Docker volumes: 1,513,096 KB; 42,538 files; 48 volumes.
- Core source files after excluding generated `node_modules` / `dist`:
  - `/opt/hrb-engine`: 6,271
  - Manus export: 1,801
  - UI Lab source: 4,259
  - Total across these three filtered source trees: 12,331 files.
- Root residual preservation: 21 high-risk/unique paths; 2,083,692 KB raw; encrypted payload 597,787,120 bytes.
- `/opt` residual preservation: 27 residual paths; 12,335,752 KB raw; 112,115 files after generated-folder exclusions; encrypted payload 280,370,416 bytes.
- n8n workflows: 35; registry snapshot stored at `docs/emergency/N8N_WORKFLOW_REGISTRY_20260822.csv`. n8n itself is cloud-hosted and independent of HRB705 availability.

The previous ~4.26 GiB figure was only the first enumerated core/runtime/data set; the later residual scan intentionally expanded coverage and found historical worktrees, evidence directories, release trees and old unification material that were not part of that first figure.

## Release-directory disposition
`/opt/hrb-engine-releases` measured 13,160,160 KB and contained 167 release directories.

A remote-history proof was run after fetching `origin/hrb-phase3-orchestration` at `c289f6fc2de67c588d4e1dcdc856514243f59289`:
- Total releases: 167
- Release SHAs resolved as commits: 164
- Resolved releases proven ancestors of the remote canonical head: 164
- Exceptions not resolvable from the directory name: 3

Therefore 164 release directories are reproducible from GitHub history and do not require preservation of their generated dependency/build output. The three exceptions were preserved separately as filtered source:
- `hrb-unified-20260808_200224`
- `hrb-unified-20260808T221436Z`
- `hrb-unified-20260808T221702Z`

Those three measured 2,096,972 KB raw; after excluding generated folders they contained 3,580 files and were encrypted into `release-exceptions-filtered-source.tar.zst.enc` (25,799,952 bytes) and uploaded to the private evacuation Release.

The release map is stored at `docs/emergency/RELEASES_MAP_20260822.txt`. The remote-history proof is stored at `docs/emergency/RELEASE_REMOTE_PROOF_20260822.txt`.

## What was deliberately not copied byte-for-byte
The evacuation is content-preserving, not disk-cloning. The following are not treated as unique source when a reproducible source or stronger backup exists:
- `node_modules`, `dist`, Vite/cache/pnpm caches and other generated dependency/build output.
- 164 release directories whose commits were proven ancestors of the remote canonical branch; their identities and SHAs are preserved in the release map.
- Docker overlay/image cache as a source-of-truth artifact. Persistent Docker volumes were separately encrypted and transferred.

No source directory was deleted during evacuation.

## n8n emergency-path cleanup
The existing workflow `UEW9wDrHC0qaaw4W` was used temporarily as a controlled HRB705 transport channel. After preservation, its workflow content was restored from pre-emergency version `1ce0171c-6569-4f87-8d6f-5669d3126943`; it is inactive and its original HRB audit nodes/connections are restored. Temporary GitHub branches created during evacuation were removed.

## Restore order for Codex/new server
1. Checkout `codex-emergency-evacuation-20260822` and verify the emergency receipts/manifests.
2. Fetch `server-rescue-ui-lab-20260822` and `server-rescue-manus-20260822`; compare by content/capability against canonical rather than blindly merging generated output.
3. Download the private Release assets from `hrb705-emergency-evacuation-20260822`.
4. Retrieve the RSA recovery private material from the separate Google Drive emergency folder.
5. RSA-OAEP-SHA256 unwrap the matching secret for each bundle, then decrypt the matching `.enc` payload with AES-256-CBC/PBKDF2.
6. Restore `hrb-postgres-20260822.dump` to a disposable PostgreSQL database first; verify schema/migrations/tests before any production restore.
7. Use the Docker-volume snapshot only as archival fallback for persisted service state. The logical PostgreSQL dump is authoritative for the main HRB database.
8. Expand the runtime/config/root/opt/release-exception bundles into an isolated staging filesystem and build a file-level provenance/classification manifest.
9. Reconcile names, renamed paths, duplicate implementations, stopped tasks and historical branches into one canonical Codex tree.
10. Run typecheck, full tests, production build, disposable restore/migrations, tenant isolation, auth/RBAC, storage and message-bus gates.
11. Only after zero-unaccounted classification and restore parity may legacy/duplicate sources be archived or deleted.

## Preservation decision
`OFF_SERVER_PRESERVATION = PASS`

This PASS covers the canonical Git code, discovered server-only source deltas, primary PostgreSQL logical data, runtime/config/object-storage content, Docker persistent volumes, high-risk root residuals, filtered `/opt` residual source/evidence, and the only three release directories not proven reproducible from remote Git history.

This is an evacuation/preservation result. It does not by itself change `REAL_DATA_ADMISSION` or prove Microsoft/Maps application E2E readiness.