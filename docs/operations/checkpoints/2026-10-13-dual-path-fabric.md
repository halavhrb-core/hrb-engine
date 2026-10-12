# Dual-path integration fabric — accepted source, publication blocked

Accepted application candidate: f52b288642c8f54162e409698235afc1b0a4054a, based on f9c4804b26b51de636298621d96c6c96de7a24c0. Subsequent checkpoint-only changes preserve the executable source; acceptance links below refer to the exact immutable candidate.

Implemented five business-service choices and strict reference mapping contracts using existing workspaces, tenant stores, audit and access boundaries. Eight concurrent identical choices return one receipt with one audit entry; delayed replay cannot replace a newer choice. Choosing native/hybrid does not grant modules, replace providers, change credentials or import business records. Providers appear inside the chosen service and existing configuration is suggested without a live-service claim.

| Gate | Exact-candidate result | Evidence |
| --- | --- | --- |
| TypeScript, full tests and production build | PASS; 1277 tests / 202 files | Canonical CI 38313853420 |
| Disposable migrations and backup/restore | PASS; 209 tables restored | Canonical CI 38313853420 |
| Tenant/authorization boundaries and dependency audit | PASS; 128 cases / 16 files | Security/Tenant CI 38313853411 |
| Python tests/security | PASS; 133 tests plus 40 subtests | Security CI 38313853599 |
| Browser acceptance | PASS; 30 cases, zero skips/failures/retries on Chromium, Firefox and WebKit | Release run 38313853890, browser job 115025699572 |
| Production switch | BLOCKED before SSH connection: missing server host | Release run 38313853890, deploy job 115027946863 |
| Fresh runtime SHA, asset bytes and protected metadata HTTP | UNVERIFIED | Server execution/read channel unavailable |
| Physical cameras/site survey/GPS and actual provider delivery/sync | UNVERIFIED / implementation pending | Separate operational receipts required |

Browser acceptance covers persisted native/hybrid choices on all five services, reloads and provider setup links; independent tenant A cannot read tenant B source/path metadata or launch its disabled fleet workspace. This is scoped synthetic-account acceptance, not approval to admit real customer data or proof of every tenant API.

The existing SSH fallback waited for browser and exact-commit canonical/security/brand success, then failed because HRB705_SSH_HOST was unavailable. It ran zero HRB705 deployment commands. Desktop Commander ping eventually replied, but the subsequent read-only host probe timed out; both n8n account links return -32603. Last previously verified live SHA remains f9c4804b26b51de636298621d96c6c96de7a24c0; no fresh live observation or release parity is claimed.

The engineer checkout was never checked out/reset. Before-test diff digest: c821085662b64e796f227d62558d42a10ee6b218ad830d6d9083fbd256d9e720. Final digest and disposable-host-runner cleanup require restored server access. The host browser result remains unverified; the independent GitHub browser receipt is authoritative for this candidate.

## Attached report reconciliation

pasted.txt describes c73a54ed2ed8cf0e399a0c36949d0e73e895abcc. GitHub comparison confirms it is an ancestor, 769 commits behind the accepted candidate. Its 92-table, migration-0025, S3/NATS and secret-scan statements are historical reported evidence for that release; they do not prove the new release or reopen admission. Current CI exercised a full disposable PostgreSQL schema and restored 209 tables. Microsoft OAuth E2E remains without a new acceptance receipt, Google Maps remains deferred, and no admission changes were made.

## Resume publication

Restore an authorized HRB705 execution channel or configure the existing production SSH workflow without exposing credentials. Check the latest canonical head and its gates before deploying; do not force-push, merge main, reset the engineer checkout, or replay an obsolete SHA. Extract and run the existing scripts/deploy-from-ssh.sh from that exact verified SHA; it preserves the checkout, runs mandatory host gates/backup/migrations, switches atomically and has application-only rollback. Record fresh runtime version, public asset byte match, anonymous serviceCenter HTTP 401 and the engineer diff digest afterward. Remove only this task's owned disposable containers after validating their ownership and preserve their logs.

Actual provider-specific OAuth/receivers/sync/commands, a unified messaging inbox, measured physical survey and DVR/GPS/Edge acceptance still require implementation and service-specific receipts. Reference mappers are not completed vendor adapters.
