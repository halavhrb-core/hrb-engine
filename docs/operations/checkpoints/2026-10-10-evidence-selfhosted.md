# HRB evidence and self-hosted integration continuation — 2026-10-10

Canonical source: halavhrb-core/hrb-engine, hrb-phase3-orchestration.
Base: 15db7961a20c3f3543eff5b1290c8b6c3ed5016a. Production: HRB705 / https://hrb.it.com.

## Implemented candidate

Migration 0068 extends the existing trust ledger and capability task kernel. No duplicate proof ledger or alternate database was created. Sensor identity uses existing tenant_devices and branch foreign keys. Every new reading stores a ledger reference and canonical payload digest. Exact replay reuses the receipt; changed content under the same external event ID fails. All links and reads are tenant-qualified. Update/delete/truncate of sensor evidence are blocked; trust ledger truncate is blocked in addition to its existing mutation guard. Database administrators remain able to alter protections; this is not an external cryptographic notarization.

The current API records an authenticated user observation, clearly labelled USER. It does not claim that a physical device authenticated or digitally signed the reading. Automated MQTT ingestion needs the device-authentication and durable-consumer adapter before field acceptance.

Freshness is policy-specific. Old/future/missing readings never expose a live value. A breach requires coverage across the configured duration and maximum gaps; clustered readings do not establish duration. One open episode suppresses repeated alerts. Recovery requires a current in-range observation and appends a recovery receipt; missing data is not recovery.

The six existing automation event recipes now have durable evidence jobs. A worker atomically creates/deduplicates an existing capability_tasks row, appends an execution receipt and completes the job. Transaction failure preserves the pending job and rolls back the effect. Admission is rechecked before each job. Backoff prevents a failing job from monopolizing the queue. There is no external publication, financial posting, identity renewal or paid model execution in this worker.

The worker is disabled by default. `HRB_EVIDENCE_WORKER_ENABLED=true` enables the serial five-second poll only after migration and actual synthetic runtime checks. This is the existing PostgreSQL outbox foundation, not a claim that pg-boss/Temporal is installed. The sensor page is extended in place rather than adding duplicate navigation.

The numerical scenario function now validates paths, ranges, horizon, evidence expiry, calibration and at least 100 scenarios; it derives scenario count from actual data. Loss stays in [0,1]. Outputs carry evidence references and calibration version. This is tested numerical code, not a deployed FastAPI service or a verified price forecast. A future authenticated adapter must resolve evidence IDs and calibration sources before calling it.

## Validation

- Local evidence policy suite: 7/7 PASS.
- Local numerical scenario suite: 3/3 PASS.
- Policy/kernel strict TypeScript check and changed-file syntax: PASS.
- Real PostgreSQL disposable-schema suite added for replay conflicts, cross-tenant foreign keys, immutability, admission, atomic rollback/retry, concurrent workers and episode/recovery.
- Local PostgreSQL suite: NOT_RUN (no usable PostgreSQL process privileges); without DATABASE_URL it reports seven skips explicitly. Canonical CI runs it against its real isolated PostgreSQL service.
- Full fresh repository TypeScript/build/regression/backup-restore: PENDING canonical CI.
- HRB705 deployment, live worker/device and field operation: UNVERIFIED.

## All requested integrations

`config/selfhosted-capabilities.json` contains twelve bundles and names every proposed component or deliberate alternative. Each is PENDING_RUNTIME_EVIDENCE. Neither the catalog nor a package manifest counts as installation. Preserve current storage/cache until tested migration/restore and API compatibility pass. Inspect runtime Redis version/features and MinIO lifecycle. Verify Timescale edition license; inspect Langfuse storage dependencies against PostgreSQL-only policy. Do not install both alternative routing or queue engines without need.

Added value is evidence-to-action: a covered temperature deviation produces a tenant task with proof, rather than a decorative status card. Later dispatch, storage decisions and accounting actions must consume the same scoped proof instead of re-creating evidence or duplicating menus.

## Access blockers and next executable steps

Both connector accounts returned -32603 on HRB n8n workflow discovery; direct canonical workflow cbTlesFIBQVsClM5 detail also failed. GitHub connector can read/write canonical source. HTTPS Git checkout has no available credential. No credentials were fetched or printed. Restore an authenticated HRB705 channel, inspect the active source/resources and dirty files read-only, then run the existing protected candidate/deploy process after CI. Do not call the old SSH fallback blindly: the inspected workflow hard-resets /opt/hrb-engine and could erase preserved development changes.

No production switch, paid installation, real-customer admission, secret change or outbound message occurred in this continuation.

## Superseding canonical validation receipt

Application commit 3ab53e5aaaa8bf679e66ca6176725fdcc0ac3877 passed canonical CI 38028809757. Full regression: 191 files, 1143 tests, zero skips. The seven real PostgreSQL sensor/worker tests passed, including rollback/retry and concurrency. Typecheck, production build, disposable migrations UP/VERIFY/DOWN and database backup/restore all passed. All source security/tenant/identity checks passed. Admission itself is mocked in the new disposable-schema worker suite; the canonical full suite separately tests the real admission gates. These results supersede the prior CI-pending paragraphs above, not the live runtime blockers.

Public inspection returns old application SHA 15db7961a and health HTTP 200. This executor made no production switch. Missing authenticated HRB705 access prevents enabling the worker and proving the twelve integration bundles. Evidence receipt: ../evidence/EVIDENCE_SELFHOSTED_20261010.json.
