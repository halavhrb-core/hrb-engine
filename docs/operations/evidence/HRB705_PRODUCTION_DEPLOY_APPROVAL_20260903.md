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

## First trigger outcome

The first authorization push produced execution `28534`, which returned `DEPLOY_RESULT=BLOCKED_LOCK`. The lock was intentionally preserved; no second concurrent deployment was forced.

The lock holder, execution `28533`, completed the preceding canonical source deployment at `8a8c88ecb8ab93118eb2d5de18cfc8d92096aa78` with `DEPLOY_RESULT=PASS`, `SERVICE_STATE=active`, local/public HTTP `200`, and `ROLLBACK=NOT_REQUIRED`.

## Lock-safe parity retry

This update is a fast-forward evidence-only commit after the prior lock holder completed. It intentionally re-enters the same existing `GitHub Push — hrb-engine` trigger so the canonical workflow can deploy the latest remote HEAD and close exact GitHub/HRB705 SHA parity. No application code, database schema, deployment script, workflow logic, DNS, secret, or customer data is changed by this commit.

## Platform-owner and tenant isolation closure

The platform-owner and tenant shells were separated at navigation, route-guard, session, and server-route boundaries. The owner control surface now presents platform administration only, while tenant administrators retain only tenant-local administration. Published owner destinations use business-functional Arabic labels and do not publish internal assistant/provider destinations in the navigation.

Source closure was completed through `831ed8d12b37c6057cb1ec49b64d4743dc15e534`, including the missing server-side owner classification for the subscription-control and platform-command destinations plus regression coverage proving that tenant administrators cannot receive those routes.

The preceding canonical execution `28538` published its runtime receipt for source head `23459019041d2287bb26d327bc347e50a3c95b41`. The subsequent execution `28539`, triggered after the owner-isolation source advanced, returned `DEPLOY_RESULT=BLOCKED_LOCK`; the lock was preserved and no concurrent deployment was forced. Because the `28538` receipt is now published, its deployment lock has been released.

This evidence-only fast-forward update deliberately re-enters the same canonical GitHub-push deployment trigger exactly once so the current owner-isolation source can be deployed without creating another repository, branch, database, deployment path, or public link. It does not change application code, schema, deployment logic, DNS, secrets, or customer data.

Final status remains `PENDING_RUNTIME_RECEIPT` until the new HRB705 receipt proves exact remote/deployed SHA parity, active service state, public/local health, `DEPLOY_RESULT=PASS`, and `ROLLBACK=NOT_REQUIRED` (or an explicit completed rollback on failure).