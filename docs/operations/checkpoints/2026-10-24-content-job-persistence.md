# W05 CP-03 durable content jobs — 2026-10-24

- task_id: `HRB-CONTENT-PIPELINE-20261013`
- request_id: `HRB-HOURLY-WORKORDERS-20261024-W05-CP03-DURABLE-JOBS`
- branch: `audit/phase1-prefill-idempotency-20261018`
- base SHA: `acd8274e161570e27bf9668d91c891c46cb0b180`
- code SHA: `b49d916b022bf18d142dc84c47e1465385afaf4f`
- evidence: `docs/operations/evidence/HRB_W05_CP03_DURABLE_JOBS_20261024.json`

## Change

Implemented the existing CP-03 persistence boundary for the existing nine-stage content pipeline:

- additive `content_jobs`, `content_stage_runs` and append-only `content_job_events` PostgreSQL structures;
- tenant-scoped job and stage idempotency with changed-payload conflict;
- bounded worker lease, heartbeat and expired-lease reclaim;
- dependency-aware stage readiness, including the visual/voice parallel legs;
- cumulative cost/result recording;
- durable, replay-safe owner approval receipt; `REVIEW_REQUIRED` cannot resume until that receipt exists.

No dependency, workflow, endpoint, provider call, generated video, publication or customer record was added.

## Receipts

- Local command: `node --experimental-strip-types --test scripts/content-production.test.ts scripts/content-job-state.test.ts scripts/content-job-persistence.test.mjs`
- Node: `v24.22.1`
- Result: **38 passed, 0 failed, 0 skipped**
- GitHub readback on exact code SHA: **7/7 files matched their saved blobs**

These tests establish the pure pipeline/state rules and source/migration structure only. They do not establish that PostgreSQL applied the migration or that the store survived a real process restart.

## Blocker and next step

The exact SHA still needs an authorized disposable PostgreSQL run covering migration, same-key replay, changed-payload conflict, two-tenant separation, lease expiry/reclaim, heartbeat rejection and durable approval readback. Frozen install, TypeScript, build, runtime and actual render/export also remain unexecuted.

At the evidence check, no exact-head Actions run existed. n8n project-preference read failed with transient MCP `-32603`, so research-table duplicate checking/insertion was not attempted.

Customer value: retries and worker restarts now have a reviewable, tenant-isolated persistence design that prevents duplicate content jobs and prevents publish-draft continuation without a stored owner receipt.
