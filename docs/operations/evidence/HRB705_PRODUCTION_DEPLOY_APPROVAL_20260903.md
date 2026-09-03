# HRB705 Production Deployment Authorization — 2026-09-03

Canonical repository: `halavhrb-core/hrb-engine`
Canonical branch: `hrb-phase3-orchestration`
Server: `HRB705`
Public domain: `https://hrb.it.com`
Canonical deploy workflow: `cbTlesFIBQVsClM5` (`HRB — Canonical GitHub Auto Deploy`)

## Owner authorization

The owner explicitly authorizes production deployment now on HRB705 from the latest remote HEAD of `hrb-phase3-orchestration`, including:

- verified PostgreSQL backup before mutation;
- canonical deployment preflight;
- applicable migrations through the canonical safe deploy script;
- restart of `hrb-platform.service` as required by the canonical deployment;
- atomic release switch only after gates pass;
- automatic rollback to the previous live release on deployment, service, health, or SHA-parity failure.

## Safety and parity rules

This authorization does not permit `main` merge, force push, destructive migration, DNS mutation, secret exposure/rotation, alternate repository/branch/database, or real-customer data manipulation.

The deployment must not be reported as successful merely because the public URL is reachable. Final PASS requires all of the following in the HRB705 receipt:

- `BACKUP=PASS`;
- `PREFLIGHT=PASS`;
- deployed SHA exactly equals the latest remote SHA that contains this evidence record;
- `hrb-platform.service` is active;
- local or public HTTP health is successful according to the canonical gate;
- `DEPLOY_RESULT=PASS`;
- `ROLLBACK=NOT_REQUIRED`, or an explicit `ROLLBACK=COMPLETED` if a gate fails.

## Pre-deployment evidence

Immediately before this authorization record, canonical source head `8a8c88ecb8ab93118eb2d5de18cfc8d92096aa78` had current-head navigation/connector/Pocket POS checks `17/17 PASS`, fresh PostgreSQL 16.15 full synthetic suite `778/778 PASS`, TypeScript PASS, and production build PASS. Public `hrb.it.com` was reachable, but its served asset fingerprint did not match that source build, so production SHA parity was not claimed.

## Trigger semantics

This evidence commit is intentionally a fast-forward push on the canonical branch so the existing `GitHub Push — hrb-engine` trigger can invoke the already-published canonical HRB705 deployment workflow. No alternate deployment path is created.

Status at commit creation: `AUTHORIZED_AND_TRIGGERED_PENDING_RUNTIME_RECEIPT`.
