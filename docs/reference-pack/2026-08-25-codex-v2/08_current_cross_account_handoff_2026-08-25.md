# CURRENT HANDOFF — Cross-account / Live Ops — 2026-08-25

This file is the eighth handoff item. It is not a historical attachment; it consolidates the newest operational facts needed by Codex so the seven historical/source references are interpreted correctly.

## Canonical workspace
- Repository: `halavhrb-core/hrb-engine`
- Branch: `hrb-phase3-orchestration`
- Evidence bus: PR #7
- Always read the current branch HEAD first; never pin execution to an old SHA from historical reports.

## Cross-account attachment problem
The original ChatGPT/File Library attachments did not automatically become available in the other Codex/account session. This reference pack exists to solve that by putting readable mirrors directly in GitHub.

## n8n evidence
Manual inspection of execution `27647` showed the overall workflow as succeeded only because the SSH node continued on error. The SSH node `Verify Owner and Agents Read Only` failed after about 20 seconds with:

`Timed out while waiting for handshake`

Therefore:
- n8n workflow engine itself was operational enough to execute/save the run;
- n8n did NOT obtain an SSH handshake/stdout from HRB705;
- execution 27647 is NOT proof of HRB705 runtime recovery.

## Manus Live Ops evidence
Read-only Live Ops was executed and published to PR #7. The result did not prove HRB705 was powered off; TCP reached the public/ingress path, while HTTP/TLS and SSH banner did not complete. Host-side states such as `hrb-platform`, `hrb-frontend`, PostgreSQL and deployed SHA remained unproven from that external environment.

Normalized interpretation:
- `SERVER_POWER=UNPROVEN`
- `HOST_NETWORK=REACHABLE_TO_INGRESS_ONLY`
- `SSH_PORT=OPEN_BUT_BANNER_NOT_SERVED` (external probe characterization)
- `HRB_PLATFORM=UNPROVEN`
- `POSTGRESQL_LIVE=UNPROVEN`
- `DEPLOYED_SHA=UNPROVEN`
- `REAL_DATA_WRITES=0`

Manus concluded that no current source-code action was proven from the external probe alone; host-side evidence was required before attributing the failure to app code or DB.

## Hosting-provider evidence discovered later
The connected mailbox contains Namecheap notices for the HRB server hosting package:
- Package: `VPS Magnetar`
- Domain: `server1.hrb.it.com`
- Namecheap sent a `Hosting Suspended` notice on 23 Aug 2026 stating the package had been suspended and required reactivation.
- A further `Hosting Auto-Renew Failed` notice arrived on 25 Aug 2026 indicating payment/renewal still had not succeeded.

This is the strongest current explanation for why SSH/TLS/HTTP probes stopped at the provider/ingress boundary. It must be resolved at the provider level before treating the symptoms as an application-code defect.

## Current execution rule
Until the VPS is reactivated/available:
- do not repeat Build;
- do not repeat Apollo;
- do not repeat blind n8n SSH runs;
- do not modify source code merely because public runtime is unreachable;
- keep `REAL_DATA_WRITES=0`.

After provider reactivation, perform fresh host/runtime evidence before any final closure claim:
1. prove server is up and reachable;
2. prove SSH/console path;
3. prove `hrb-platform` / `hrb-frontend` / Caddy / listener 3101;
4. prove PostgreSQL;
5. prove local health/version;
6. prove public `/`, `/login`, `/api/version`;
7. prove `DEPLOYED_SHA == CANONICAL_HEAD` or explain/fix the mismatch;
8. then complete remaining tenant/security/backup/restore/synthetic-admission gates.

## Real data policy
Keep:
`REAL_DATA_WRITES=0`

Target before owner supplies real data:
`PLATFORM_FINAL_CLOSURE=PASS`
`CORE_PLATFORM_READY=PASS`
`REAL_DATA_ADMISSION_READY=PASS`
`REAL_DATA_SOURCE=WAITING_OWNER`
`REAL_DATA_WRITES=0`
