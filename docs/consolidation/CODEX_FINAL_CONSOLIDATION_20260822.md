# HRB — Codex Final Consolidation Handoff — 2026-08-22

## Authority and scope

- Canonical source branch at start: `hrb-phase3-orchestration`
- Canonical source SHA: `c289f6fc2de67c588d4e1dcdc856514243f59289`
- Final isolated consolidation branch: `codex-hrb-final-consolidation-20260822`
- Runtime code SHA actually tested: `7e36f937ee761732259de90a32ae7479dd373649`
- Production switch: **NO**
- Main merge: **NO**
- Real-customer-data write during gate: **NO**

## Emergency preservation already outside HRB705

The off-server preservation package remains the recovery authority for server-only material:

- emergency handoff branch: `codex-emergency-evacuation-20260822`
- UI rescue branch: `server-rescue-ui-lab-20260822`
- Manus rescue branch: `server-rescue-manus-20260822`
- private release: `hrb705-emergency-evacuation-20260822`
- private recovery key material: stored separately outside GitHub in the designated Google Drive recovery document.

No secret value is stored in this repository.

## Rescue classification

The rescue branches were compared by file/blob against the canonical source. They were **not** merged wholesale.

- Matching engine/geo/pricing/reputation/visibility and many architecture documents: already identical in canonical.
- Rescued package metadata: older or already superseded; not used to downgrade canonical dependencies.
- rescued `rbac.ts`: `SUPERSEDED_SECURITY_DO_NOT_MERGE`
- rescued `organizations.ts`: `SUPERSEDED_BY_TENANTS_MODULES_DO_NOT_MERGE`
- rescued `approvals.ts`: `SUPERSEDED_BY_DOMAIN_APPROVALS_DO_NOT_MERGE`
- rescued `documentExtractions.ts`: `SUPERSEDED_BY_ACCOUNTING_AI_INGESTION_DO_NOT_MERGE`
- rescued `reconciliation.ts`: legacy-schema reference only; unsafe numeric tenant fallback; not merged.
- rescued `pendingEvents.ts`: legacy-schema reference only; unsafe numeric tenant fallback; not merged.
- `e3-orchestration`: accidental captured `less` terminal help output; `ACCIDENTAL_TERMINAL_OUTPUT_DO_NOT_MERGE`.
- inventory/rescue manifests: evidence only.

## Genuine capability gap found and repaired

Read-only scanning of the canonical ref proved that PostgreSQL tables `reconciliation_items` and `pending_events` existed and were consumed by `auditReadiness`, but had no current server writer/mutation.

A new current-schema router was implemented instead of copying the legacy rescue code:

- `server/routers/auditEvidence.ts`
- registered as `auditEvidence` in `server/routers.ts`
- DB regression coverage: `server/routers/auditEvidence.db.test.ts`

Controls in the new writer:

1. `enterpriseProcedure("accounting", "accounting")` on every operation.
2. tenant id is resolved from authenticated session context; no `tenantId ?? 1`, no default-customer fallback.
3. every SELECT/INSERT/UPDATE carries the tenant key.
4. reconciliation state transitions preserve explanation and resolver attribution requirements from migration `0020`.
5. a posted pending event requires a resolved reference.
6. a `voice` pending event is accepted only if the referenced `voice_recordings` row is completed for the same tenant **and the same authenticated user**, preserving the consent/storage boundary of the current voice router.
7. cross-tenant mutation attempts are covered by DB tests.

## Full isolated gate

Execution: `27541`

Tested code SHA: `7e36f937ee761732259de90a32ae7479dd373649`

Result:

- candidate branch: `codex-hrb-final-consolidation-20260822`
- typecheck: PASS
- static PostgreSQL/workflow contracts: PASS
- production build: PASS
- migrations through the canonical deployment sequence: PASS
- test database: disposable PostgreSQL restored copy
- full tests: **535 passed**
- `FULL_TESTS=PASS`
- `CORE_GATE=PASS`
- `CORE_GATE_EXIT_CODE=0`
- production write: NO
- real customer data write: NO
- production switch: NO

The n8n one-time gate was restored to its original canonical-branch definition after the run.

## Consolidation decision

`CODEX_CONSOLIDATION_CODE_GATE = PASS`

This means the isolated Codex branch is a verified consolidation candidate. It does **not** authorize deletion of HRB705, removal of encrypted recovery assets, merge to `main`, DNS changes, destructive migrations, secret rotation, real-data transfer, or external/government/financial production activation.

The old server should remain available until a new target host restores the encrypted recovery package and proves destination SHA/runtime/database parity. If HRB705 becomes unavailable first, the off-server preservation package and this branch are the recovery inputs.