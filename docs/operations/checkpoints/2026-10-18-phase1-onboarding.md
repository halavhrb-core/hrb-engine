# HRB phase 1 — registration and initial setup
Date: 2026-10-18 Asia/Riyadh. Status: BLOCKED_NOT_ACCEPTED_NOT_TRANSFERRED.
Task/idempotency key: hrb-phase1-onboarding-extraction-20261018.

## Authorized scope
User explicitly requested an independent branch and isolated external preview for extraction from halavhrb-core/hrb-engine. This narrowly overrides the prior no-parallel-branch guidance for this task, not for production or main.
Include login/signup, verified identity, institution creation, initial activity-specific setup, unique identifiers/classification, owner review, consent and readiness/connection tests. Camera/QR/extraction are included only where needed by setup.
Exclude sales, purchases, stock movements, accounting transactions, payroll, daily employee/representative operations, marketing, chat execution and automation. Setup metadata about these services does not authorize their operational endpoints.
A 0–25% phase label is a scope name, not a measured completion percentage.

## Source and runtime receipts
- Canonical remote head, independently read using git ls-remote on the authorized host: 4655770512b57bd99213c95e80e6d7fa3d4fa633.
- Public https://hrb.it.com/api/version returned commit bd02a9cde160150641d35ce39dd8d4b640e49dde, canonicalHead 4655770512b57bd99213c95e80e6d7fa3d4fa633, canonicalAligned false, buildId null, builtAt null.
- Engineer checkout /opt/hrb-engine: bc306b42b80253380c36b34d25883662f1719449, branch ops/live-saas-20261001-1419; 15 tracked modified plus 12 untracked entries.
- Dirty diff reviewed for route registration, RBAC and package dependency changes: advisor route/router and @n8n/chat addition are outside phase-1 handoff. SmartCapture and SubscriberDashboard modifications still require detailed review.
- Dirty state was preserved without resetting/stashing/editing the original checkout. Local-only evidence: /opt/hrb-ops/phase1-onboarding-20261018/source-status-before.txt, source-diff-stat-before.txt, source-dirty-manifest.json (SHA256 per dirty file), source-dirty-private.patch (mode 0600; DO NOT export).
- Independent local worktree created: /opt/hrb-worktrees/phase1-onboarding-20261018, branch work/phase1-onboarding-20261018, base 4655770512b57bd99213c95e80e6d7fa3d4fa633.
- Same branch created through GitHub after confirming it did not exist remotely.
- This is a preparation branch inheriting the repository, NOT a phase-only source package. No full-repository archive was delivered to Koder.

## Focused inventory and extraction boundaries
| Component | Observed source | Extraction requirement / unresolved dependency |
|---|---|---|
| Login/signup UI | client/src/pages/LoginPage.tsx; client/src/lib/authEntry.ts | Keep verified signup/login and provider readiness; retain validation and secure return target checks |
| Verified email enrollment | server/_core/subscriptionSignupRoutes.ts | POST /api/auth/subscription/start and /verify; verify OTP before transactional provisioning; preserve session signing and tenant membership |
| Google enrollment | server/_core/googleSignupRoutes.ts; server/auth/oauth-adapters.ts | Signed transaction and verified Google identity; real provider callback not tested in this run |
| Microsoft enrollment | server/_core/microsoftOAuth.ts | Signed signup intent, business name, nonce and tenant validation; real provider callback not tested |
| Durable institution creation | server/_core/subscriberProvisioning.ts | users, tenants, tenant_memberships, tenant_subscriptions, legal_data_admissions, business_activation_journeys, business_onboarding_audit_log; preserve transaction and duplicate guard |
| Initial setup | client/src/pages/ActivationJourneyPage.tsx; server/routers/businessOnboarding.ts | Auth/session, entryPolicy, journey, startTrialActivation, submitBusinessIdentity, role templates and permitted connection metadata; platform-owner review remains separately guarded |
| Mixed dashboard | client/src/pages/SubscriberDashboard.tsx | Imports InstitutionOperations and calls tenantAdvisor.status; cannot transfer whole page as phase-only UI |
| Mixed setup dependency | ActivationJourneyPage.tsx | Calls retailOperationalControls.closure.resolveBootstrap and claimBootstrap; must extract bounded setup dependency without daily retail operations |
| QR/camera | server/routers/smartCapture.ts; shared/site-qr.test.ts; server/capabilities/qrSvg.test.ts | Capture upload/analysis depend on legal admission, consent, object storage and vision provider. Physical camera, scan and extraction acceptance remain unverified |
| Server composition | server/_core/index.ts; server/routers.ts | Existing entry imports daily-operation routes and workers; a phase-specific entry/router allowlist is required before packaging |
| Schema | drizzle/0015_otp_codes.sql, 0039_zero_friction_onboarding.sql, 0041_onboarding_tenant_integrity.sql, 0042_flexible_data_onboarding.sql | These are related migrations, not a complete standalone migration dependency closure |
| Libraries | package.json, pnpm-lock.yaml | React, React Router, tRPC, Express, Zod, pg, Drizzle, jose, nodemailer; QR libraries jsqr/qrcode. Full manifest includes out-of-scope dependencies; exact reduced lockfile/build unverified |
| Containers | Host docker ps | PostgreSQL 16 test containers and PostgreSQL 15 production observed; do not copy production containers, volumes, environments or data. Object storage/vision only if setup requires them; no evidence of a dedicated phase preview |

## Tests
The user-reported historical “five suites / 33 passes” is preserved as a claim, NOT independently verified as a historical receipt.
Started a new targeted run on the clean source worktree:
pnpm exec vitest run server/signup-entry-flow.test.ts server/onboarding-ui-integrity.test.ts server/business-onboarding.contract.test.ts server/onboarding-schema-integrity.contract.test.ts server/flexible-onboarding.contract.test.ts

The process uses the existing same-base node_modules via a local symlink, with DATABASE_URL removed. Expected log path: docs/operations/evidence/phase1-20261018/five-suites.log. Remote PID: 3177772.
Result and exit code were NOT retrieved: Desktop Commander returned a monthly usage limit and instructed not to retry/reconnect. Do not mark tests passed, failed, or 33 based on launch.
Some suites inspect source strings; even a pass cannot prove email delivery, OAuth, persistence or API isolation.

Read and reviewed existing tests:
- server/verified-subscriber.db.test.ts: transactional persistence/readback and concurrent duplicate enrollment.
- server/auth/otp-concurrency.db.test.ts: one-time use, attempts cap, purpose isolation, failed-delivery invalidation, malformed hash and expiry; audit recorder mocked.
- server/onboarding-schema-integrity.db.test.ts: two synthetic tenants, cross-tenant actor/evidence FK rejection and resumable plan persistence. This is schema-level proof, not complete authenticated API isolation.
These tests were NOT rerun with PostgreSQL in this task.
Existing platform audit records at docs/operations/checkpoints/2026-10-17-platform-audit.md are historical executor evidence, not independent acceptance for the extracted package.

## Destination verification
Accessible spaces were enumerated through the final cursor:
- halavhrb: page_space_1abe7953729481919ea85d2acdea33b4; root https://chatgpt.com/space/page_6ad32f1185f4819199f1064c4acc2b9a.
- HRB705 Hala: page_space_e74dba70b35881919bf9a405f8db6ea6; root https://chatgpt.com/space/page_6ad32eb610d08191b62de815dab002d1.
Both root pages contain introductory placeholders, not a verified Koder destination. No space/project was created or edited. Obtain the exact existing Koder project URL and intended space before final transfer. Never ask for passwords or OTP.

## Resume in order
1. Restore authorized server execution capacity through the existing Desktop Commander account, or another explicitly authorized server execution channel. Retrieve PID/log result first; do not repeat a completed test unnecessarily.
2. Fetch the same remote branch into the local worktree, preserving untracked test log. Review any source drift before changes.
3. Finish dirty-file review and locate exact original 33-test receipt with file names, command, source SHA and date.
4. Implement bounded frontend/server entrypoints and dependency/schema closure. A hidden daily menu is insufficient; daily API handlers must be absent from the extracted runtime.
5. Build a disposable synthetic-only PostgreSQL test environment; never reuse production connection/volumes.
6. Prove verified signup, institution persistence/readback, replay/duplicate handling, and two-session cross-tenant denial through real HTTP and PostgreSQL. Record audit receipts.
7. Configure test SMTP and provider callback origins through secure configuration. Test actual mailbox delivery/expiry/replay and Google/Microsoft when enabled. Never fabricate delivery or identity.
8. Prove camera permission/denial, repeated scan deduplication, QR-type distinction, source attribution, missing-field handling and owner review using synthetic setup samples; distinguish physical-phone evidence from browser emulation.
9. Build a secrets/customer-data-free phase-only package; record explicit allowlist, lockfile, runtime images, migrations, tests, checksums and source SHA.
10. Deploy only to verified isolated preview, test browser/API/DB there, and compare its runtime SHA with packaged source. Then transfer to verified existing Koder target and chosen space, with readback receipt.

## Acceptance / blockers
BLOCKED: external execution capacity; no test-result receipt; phase-only package not built; external identity delivery not tested; complete API tenant isolation not proved; physical camera/extraction not proved; preview not deployed; destination ambiguous.
No production mutation, customer write, DNS change, main merge or final transfer occurred.
