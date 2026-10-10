# Customer controls and first-photo capture — 2026-10-01

Based on PR #51 head bc306b42b; detached validation worktree, no new branch or repository.
Reported evidence: IMG_5551.jpeg and owner's report of inert capture, fake usage, role switching and placeholder workspace.

Changes:
- Remove client-selected role simulation and hardcoded usage (126 used, 2 reserved, 874 remaining).
- Replace local-only success toggling with tenant/user-keyed reads of the existing automation task API and registered action targets. No automatic business execution is claimed.
- Enforce dashboard and per-target permissions in GET /api/tasks/automation; exclude global-owner targets.
- Workspace uses existing server-authoritative navigation. Primary actions expose capture, warehouses, inventory, manufacturing and tasks where authorized; remaining tools are collapsed.
- Warehouse page now creates/lists through the existing admitted inventory API. No second warehouse model or table.
- Settings hides provider keys, agent console and source controls from tenant users; tenant header returns to workspace.
- Register /smart-capture in the server permission map (previously unknown and denied).
- Start capture opens the native image input synchronously in the user's click, then creates the session and uploads the chosen entrance image against the returned ID. Capture resumes under a tenant/user-qualified local key and errors are visible.
- Physical iPhone camera behavior and production image storage/AI readiness remain unverified.

Verification:
- Locked offline pnpm install: PASS (pnpm 10.4.1; no dependency or lockfile change).
- Targeted role/capture/API tests: 27 PASS.
- Actual disposable PostgreSQL warehouse create/list, cross-tenant isolation and stock rollback: 2 PASS. No production data was seeded.
- Full suite with DATABASE_URL unset: 802 PASS, 114 skipped, 0 failed.
- A broader disposable PostgreSQL suite did not complete; it initially exposed the missing smart-capture permission route, subsequently fixed. It is not counted as a full PostgreSQL PASS.
- TypeScript: PASS. Production build: PASS. Diff whitespace check: PASS.
- Public health HTTP 200 is availability evidence only.

Release state:
Candidate is saved to the existing ops/live-saas-20261001-1419 PR #51.
Canonical merge/fresh CI and deployment remain pending. The live source has concurrent uncommitted advisor/capture/readiness changes; this task does not overwrite them or claim source parity.
No production deployment or real-photo/AI E2E is claimed.

## Publication follow-up
- Integrated preserved tenant advisor/readiness changes from existing server checkout.
- Factory navigation uses current-tenant template and hides unrelated sectors and departments, independent of broad enabled modules.
- Separate native camera and phone-library selectors both create and upload against server-issued sessions.
- Settings membership presentation is restricted to current institution.
- Deployment verification restores schema only into the disposable test database; production cutover backup remains full and untouched.
- Storage env in env.production points at loopback port9000; no service listens there and runtime does not load that file. Real image upload remains blocked pending genuine approved storage. No invented readiness or provisioned residency.
