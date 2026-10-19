# Phase-one onboarding PostgreSQL CI gate — 2026-10-19

Task: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018`

## Change

- Added the existing `work/phase1-onboarding-20261018` base branch to the canonical pull-request trigger.
- Added one isolated `postgres:16` acceptance job. It provisions the existing disposable schema, then runs `check:onboarding`, `test:onboarding`, and `build:onboarding` in that order.
- Added a repository-owned contract verifier and six tests that reject a missing base trigger, missing PostgreSQL service, reordered commands, secret use, and external/deploy commands.
- Applied the same CI definition to PR #78 (ab791628ca1d5c5a7c279686a7a0842dc56b0296) and PR #79 (6749bfc94cfaa13349e760a3853558cfdb2c485e) without merge, deployment, production data, or customer data.

## Verified before save

- The onboarding database suite contains nine real PostgreSQL/loopback cases: two institutions and browser sessions, cross-tenant denial, OTP replay denial, six concurrent prefill retries, changed-definition conflict, tenant/type/rejection boundaries, tenant-scoped terminal owner review, and exactly-once zero-quantity item creation with receipt reuse.
- Local CI-contract tests: 6/6 pass.
- Repository workflow-startup validator: 13/13 definitions pass.
- Automatic run 39274818088 for 6749bfc94cfaa13349e760a3853558cfdb2c485e still reported `BuildFailed/startup_failure` with zero jobs, but its event snapshot used the old PR #79 base a39cb2ec46fa69c6d293cc4289e112116e01a8bf. It is not PostgreSQL acceptance and is not used as proof of the new base-triggered gate.

## Safety and next gate

The job uses only a GitHub-hosted runner, frozen dependencies, a disposable local PostgreSQL service, synthetic SMTP/session data, and a scoped build. It has no secrets, SSH, deployment, external-message, or production-database step.

Because the pull-request event continued to use its earlier base snapshot, commit `678a027d23f2b5b20605f5c670ca26961b8778ab` added a push trigger restricted to the existing audit branch. The seven-case contract now also rejects removal of that trigger.

GitHub received the matching `push` event as run [39275573463](https://github.com/halavhrb-core/hrb-engine/actions/runs/39275573463), but returned `BuildFailed/startup_failure` before creating any job. This isolates the remaining blocker above repository YAML/job execution: the named acceptance job did not start, no runner was allocated, and PostgreSQL/typecheck/tests/build were not executed.

No inventory movement may be added until repository Actions execution is restored and this exact gate completes successfully.
