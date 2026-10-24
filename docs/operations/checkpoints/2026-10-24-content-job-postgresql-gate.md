# W05 CP-03 live PostgreSQL acceptance gate — 2026-10-24

- task_id: `HRB-CONTENT-PIPELINE-20261013`
- request_id: `HRB-HOURLY-WORKORDERS-20261024-W05-CP03-POSTGRESQL-GATE`
- branch: `audit/phase1-prefill-idempotency-20261018`
- base SHA: `68fdb333918012d3f454d6d1a4bdf8a0a0c8e968`
- code SHA: `d402029ce47bba3b0ad4df9e08f095b23fdb390d`
- evidence: `docs/operations/evidence/HRB_W05_CP03_POSTGRESQL_ACCEPTANCE_GATE_20261024.json`

## Integrated package

The existing canonical `quality` job now runs two explicit CP-03 steps after provisioning its disposable PostgreSQL 16 schema:

1. source/state/migration contracts;
2. a live store test that traverses job creation through all nine pipeline stages.

The live test declares 11 sequential cases for replay/conflict, two-tenant separation, lease theft/heartbeat denial, expired-worker restart, stage dependencies and parallel legs, review state, persisted owner approval, completion totals and immutable events. `DATABASE_URL` is required by the command, preventing a missing database from becoming a skipped PASS.

No workflow, database, dependency, provider integration, publish endpoint or customer record was added.

## Receipts and boundary

- Local source command: `node --experimental-strip-types --test scripts/content-production.test.ts scripts/content-job-state.test.ts scripts/content-job-persistence.test.mjs`
- Local result: **39 passed, 0 failed, 0 skipped** on Node v24.22.1.
- GitHub source readback: **4/4** expected blobs.
- Exact-head run: [40118885603](https://github.com/halavhrb-core/hrb-engine/actions/runs/40118885603)
- Actions result: `startup_failure`, **0 jobs, 0 check-runs**.

Consequently, the 11 PostgreSQL cases, frozen install, TypeScript, build, runtime and video generation remain unexecuted. This commit is an executable acceptance gate, not acceptance evidence.

n8n project preferences and table discovery both returned transient MCP `-32603`, so duplicate checking and row insertion were not attempted.

## Next

Restore GitHub Actions job creation and rerun code SHA `d402029ce47bba3b0ad4df9e08f095b23fdb390d`. Require the named CP-03 live PostgreSQL step plus TypeScript and build receipts on that same SHA. Only after those pass should the existing rendering stages be connected.
