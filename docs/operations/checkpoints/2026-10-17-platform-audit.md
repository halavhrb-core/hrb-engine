# HRB platform and connector acceptance — 2026-10-17

## Scope and source
Owner requested full platform inspection and tested completion from registration through orchestration and publication. Resume the existing owner-deep-audit task. Canonical base: 586c5f1d2e02aec676d465b5471139b9e8e43aa3. Live application before work: bd02a9cde160150641d35ce39dd8d4b640e49dde, canonicalAligned=false. Existing dirty engineer and production checkouts were preserved. Work uses a detached worktree in the same repository, not another branch or repository.

## Confirmed defects and repair
The real PostgreSQL OTP regression failed three cases before repair: used=true without used_at violates the existing constraint; concurrent requests lose attempt increments; invalidation after delivery failure was scoped only by hash. Record used_at on every consumption, serialize verification with a row lock and transaction, and scope failed-delivery invalidation to email/purpose/hash. Six PostgreSQL regression cases now pass, including sixteen simultaneous correct verifications with exactly one success and twelve wrong attempts capped at five.

## Acceptance evidence
1296 baseline tests on 205 files pass with no skips, including 25000 synthetic ingestion records with approval, reconciliation and scoped rollback. Final changed-source regression excluding the unchanged volume case: 1301 tests on 205 files pass, no skips. Two additional live PostgreSQL tests prove durable verified-subscriber provisioning and one institution across four simultaneous callbacks. TypeScript and production build pass. Twenty-four release/rollback/workflow/PostgreSQL contract tests pass; dependency audit reports zero findings among 1134 dependencies. Synthetic backup/restore passes with 211 tables; restore database teardown is verified. All 34 browser cases pass on Chromium, Firefox, WebKit and mobile WebKit in 3.9 minutes. These are synthetic/emulated checks, not physical-device acceptance.

## Live connector boundary
Public provider readiness says Google and Microsoft configured, Apple not configured, and email OTP not configured. Configuration is not proof of token exchange, delivery or synchronization. Self-hosted n8n health is HTTP 200; cloud connector calls fail internally. Exact institutional-email-scoped connection registry contains no records; no other tenant registry was read. No external provider token, real business content, camera recording or production secret was fetched or changed.

## Release boundary
Existing exact-base Actions run 38790766988 failed before jobs (startup_failure; cause unverified). Fresh exact-candidate CI and the canonical backup/release/rollback gates remain required before a production success claim. Full external-provider operation, physical iPhone/DVR acceptance and intelligent autonomous business execution remain unverified. The legal case is outside this task.

Evidence: ../evidence/HRB_PLATFORM_AUDIT_20261017.json

## Final source publication and release result
Code and acceptance evidence were fast-forward published to the canonical branch at 3c6323ecb094f870c503f4f8f54c2c930c6a7106. Fresh push run 39000540896 and direct Canonical CI run 39000596181 both conclude startup_failure with zero jobs. The underlying Actions startup cause is unverified. Production deployment was not attempted; public /api/version still reports the prior application SHA. Local successful tests do not become a remote CI receipt. Restore and all 34 browser tests finished successfully.

GitHub also reports 967 open default-branch dependency alerts (28 critical, 362 high, 502 moderate, 75 low); a sample includes root Python requirements and duplicated/archived manifests. This is a different scope from the zero-finding current canonical Node audit. Active Python dependency exposure and default-branch alert triage remain open; main was not changed.

Next: recover the exact-SHA Canonical CI startup, resolve applicable runtime Python/default-branch findings, rerun required gates and the approved canonical release/rollback procedure, then verify deployed SHA and health. Configure official email/Apple and provider authorization through secure owner flows; external delivery, camera/device and agent execution require actual receipts. Do not convert any catalog entry or configuration flag into a claimed live connection.
