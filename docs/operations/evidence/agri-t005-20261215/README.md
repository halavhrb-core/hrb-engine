# T-005 — Active field admission for imported crop cycles

Date: 2026-12-15, review time reference 2026-12-15T06:22:48+03:00. Parent bc4d82ae0faceec4fe0dcdabd48e16041a0afe14; canonical a855816b31b5a1613f11e335d606883dd5cd8be7 (review was six commits ahead and one behind). T-004 remains BLOCKED on actual DB/CI; this independent T-003 finding is addressed next, not a repeat of T-004.

## Goal and acceptance
Prevent imported crop cycles from being created for inactive fields or another tenant. Verify active/absent/inactive/foreign fields, duplicate behavior and date rejection. Final gate: run actual PostgreSQL apply transaction with disposable A/B tenants and concurrent deactivation, confirm rejected rows do not increase, verify full TypeScript/build and integration suite.

## Change
One SQL lookup in server/routers/ingestionCore.ts:455 now adds `AND is_active = true LIMIT 1 FOR SHARE`. Manual path already requires active fields. Import apply passes the transaction executor (source lines 957–1032 at parent); row share lock is intended to prevent concurrent deactivation during the transaction. No new API, schema or production change. Lock semantics and permissions not validated on actual PostgreSQL.

## Evidence
Executed the same verify function saved in check.mjs with exact source fetched from parent, then one replacement. Only explicit TypeScript annotations were erased. SQL text and bound values captured; mock rows are selected according to the predicate. This does not run the app, SQL engine, RLS or actual lock behavior. Baseline 7/10; candidate 10/10.

| Check | Before | After |
|---|---|---|
| active field creates cycle | PASS | PASS |
| inactive field rejected before insert | FAIL | PASS |
| other tenant field rejected | PASS | PASS |
| inactive A cannot use active B with same code | FAIL | PASS |
| missing field rejected | PASS | PASS |
| active A selected instead of active B | PASS | PASS |
| existing cycle remains idempotent | PASS | PASS |
| reversed dates rejected before any SQL | PASS | PASS |
| invalid date rejected before any SQL | PASS | PASS |
| manual and import require active tenant field; import requests row share lock | FAIL | PASS |

Run locally from repository root: `node docs/operations/evidence/agri-t005-20261215/check.mjs`. No network, database or paid workflow is needed for this boundary check. PostgreSQL client/server and Vitest were unavailable in the local environment; canonical push CI reports startup_failure. The test file's verify function ran in isolated JavaScript; the Node wrapper itself was not executed here. No final acceptance claim.

## Farmer impact and scope
A retired field should not receive a new imported crop cycle (or downstream schedules derived from that cycle). This reduces a source of inaccurate planning; water or financial savings not measured. Import error remains FARM_FIELD_REFERENCE_NOT_FOUND, which does not distinguish retired from missing fields. A future user-facing explanation should suggest reviewing the selected active field without exposing another tenant's existence. No interviews, field trials, production or real customer data, n8n or paid jobs. Existing review branch reused; no merge or deploy.
