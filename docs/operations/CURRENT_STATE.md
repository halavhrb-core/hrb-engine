# Current state

Updated: 2026-08-05T14:30:00.000Z

## Verified
- Standing owner authorization is active for automatic verified production deployment from the canonical branch to HRB705 and https://hrb.it.com, with mandatory automatic rollback on failure (task HRB-APPROVAL-20260805-007).
- PostgreSQL foundation committed: pg-core schema, node-postgres driver, ON CONFLICT upsert, pg dependency/lockfile, repaired wouter patch, and an 18-table Drizzle baseline (task HRB-AUTO-20260805-006).
- Focused verification passed three consecutive runs: PostgreSQL contract, schema/database TypeScript, and Drizzle migration checks.
- Canonical branch-wide CI and PostgreSQL contract gate are committed (task HRB-AUTO-20260805-005); detector tests passed three consecutive local runs (9/9), and workflow YAML parsed three times.
- GitHub Actions run 30971953176 was created but ended with `startup_failure` before any job started; remote typecheck/test/build results are not yet available.
- HRB Execution Pulse is installed on the canonical branch: every push generates an Arabic Actions summary plus JSON/Markdown evidence artifact; local generator smoke test passed.
- Repository and branch exist and are writable through the GitHub connector.
- n8n HRB Server Agent is connected to HRB705; manual inventory execution 12126 started.
- Canonical schema, driver, package manifest, and lockfile no longer install or import MySQL; accounting raw-query compatibility remains under safe rewrite.
- Required operating files were absent before this change.
- The current n8n workflow named “HRB Unification — One Time 20260805” is a release-health probe, not a source unification/build implementation.

## Status
- PostgreSQL foundation: VERIFYING (task HRB-AUTO-20260805-006); core conversion is committed, disposable-database and full-CI verification remain.
- Canonical CI gate: BLOCKED (task HRB-AUTO-20260805-005) at GitHub Actions startup; implementation commit a8869cb4.
- Owner deep audit: VERIFYING (task HRB-QA-20260805-004); error reporting, deployment parity, AI, voice, media, accounting persistence, and full-report scopes committed.
- Confirmed defect: AI API key UI stores only a hint and connection test never calls the provider; journal entry page is a non-persistent placeholder.
- Structural inspection and Microsoft readiness are integrated into the single owner HRB Monitor route.\n- In-platform HRB Monitor: VERIFYING (task HRB-OPS-20260805-003); API, owner console, chat, and monitoring-sector entry committed. Clean-checkout typecheck/render verification pending.
- Owner-visible execution reporting: COMPLETED (task HRB-OPS-20260805-002)
- P0 PostgreSQL conversion: VERIFYING (80%)
- Microsoft login end-to-end verification: NOT_STARTED
- UI/route/API integration inventory: NOT_STARTED
- HRB705 inventory: WAITING_EXTERNAL (execution 12126)
- Production deployment: APPROVED_CONTINUOUS_AFTER_GATES
- Legacy service/file deletion: CANDIDATE_REMOVAL only

## Evidence
- Standing deployment authorization: commit 8e790368; ledger task HRB-APPROVAL-20260805-007.
- PostgreSQL head before state updates: 220b0bf9; Actions run 30975151595 ended startup_failure before jobs.
- Canonical CI commits: ce91057b, 80d3bc36, a8869cb4; Actions run: https://github.com/halavhrb-core/hrb-engine/actions/runs/30971953176
- HRB Monitor commits: 64c68e44, ac1301fec, e7e8905b, cf7f6374, 532a2a88.
- Read-only HRB705 inventory execution 12215 started; execution result retrieval is blocked by the current n8n connector operation error.

## Next

### Manus Session — 2026-08-05T14:30Z

### Manus Session — HRB-UNIFIED-WRAP-20260806-V1

**Completed:**
- `server/_core/aiProviderAdapter.ts`: OpenAI→DeepSeek fallback, Circuit Breaker (3 failures→OPEN→60s), 7 states
- `server/routers/chat.ts`: unified chat, session context by tenant+user+session, no browser→provider
- `server/routers/apiKeys.ts`: AES-256-GCM, show-once, last-4, audit, rotation, test
- `server/_core/tenantGuard.ts`: tenant from auth only, cross-tenant denial, RBAC hierarchy
- `client/src/components/SectorChatBox.tsx`: unified chat UI, 6 sectors
- `server/hrb-acceptance.test.ts`: 21 new acceptance tests
- TypeScript: **0 errors** | build: **180.5kb** | tests: **37/48** (11 BLOCKED_CONNECTOR)
- Platform readiness: **68%** (13/19 components)

**BLOCKED_CONNECTOR:** PostgreSQL DATABASE_URL — migration 0003 ready for Codex→n8n→SSH→HRB705

**Error Cause (confirmed):**
- `DATABASE_URL` injected by Manus platform = `mysql://gateway05.us-east-1.prod.aws.tidbcloud.com:4000/...`
- `pg` driver attempts SSL handshake → `There was an error establishing an SSL connection`
- Root cause: Manus platform injects TiDB MySQL URL automatically. PostgreSQL URL required from HRB705.

**Completed in this session:**
- `drizzle/0003_phase3_tables.sql` — 15 missing Phase 3 tables, idempotent, BEGIN/COMMIT, IF NOT EXISTS on all objects. Ready for Codex via n8n→SSH→HRB705.
- `server/_core/errorHandler.ts` — Arabic error messages + correlation_id + no SQL/stack leak to client
- `server/_core/trpc.ts` — errorFormatter hides stack trace from tRPC response
- TypeScript: **0 errors** | pnpm build: **161.1kb** ✓
- Tests: 16/27 pass (11 fail = BLOCKED_CONNECTOR — all require live PostgreSQL)
- API error response verified: `{"message":"خطأ في قاعدة البيانات [CID]","data":{"stack":null}}`

**BLOCKED_CONNECTOR:** PostgreSQL DATABASE_URL not available in Manus sandbox.
Migration `0003_phase3_tables.sql` ready for Codex via n8n→SSH→HRB705 (task HRB-P3-20260805-002).

Rebuild accounting queries with PostgreSQL parameterization and explicit external-file consent controls, then run a disposable PostgreSQL migration test and full CI.

Resolve the GitHub Actions startup failure, then complete the PostgreSQL conversion and rerun the canonical typecheck/test/build/contract gates.

Enable/read the owner observer CI run, complete PostgreSQL conversion, then replace fake AI success and implement verified voice/media/accounting persistence before any production deployment.

Convert schema and queries to PostgreSQL in one tested change; update lockfile; run typecheck, tests, build, and PostgreSQL gate before push/deploy.
