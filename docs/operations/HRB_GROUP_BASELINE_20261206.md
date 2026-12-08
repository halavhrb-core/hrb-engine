# HRB GROUP — development baseline / 2026-12-06

The approved group structure is four products; CORE and Command are shared capabilities, not additional products. Reuse source from the exact commits in groupRegistry.mjs. Source existence is not production operation. This candidate adds a read-only inventory and gate evaluator; it does not create a new public API, dashboard, authentication system, scheduler, or product deployment.

## P0 freeze and evidence
1. Preserve existing release and dirty work. Do not change production without approval. Collect exact release SHA and manifest, PostgreSQL read-only inventory and disposable restore/tenant tests; review public listening ports and firewall before proposing closures. Never close a port without owner/rollback review.
2. Repair CI startup_failure: check Actions organization/billing/policy, use existing canonical CI workflow and exact SHA, then run equivalent isolated local checks as fallback. A local result does not replace CI.
3. Protect first Business onboarding. Prove identity/email, isolated DB, authorized storage, backup/restore and first tenant readiness before admissions; lack of an enrolled customer is not itself a defect.
4. Reuse existing /command owner UI and authorization boundary in a subsequent integration after route/role review; this candidate deliberately adds no browser-visible private repository metadata or live endpoint. No runtime claims until current evidence.
5. Smart Home: extract/reuse the registry XR/edge code after reviewing dependencies and consent. Keep local device commands local and authorized. Sawti: reuse hrb-audio, preserve originals, no covert recording, no unsupported phone background claims. Office: preserve existing 40-service preparation and portal handoffs; implement scoped durable cases only after privacy/security review.
6. CORE: version shared contracts; product-scoped credentials and storage, per-product workers and queues, circuit breaking, independent subscriptions and deploy/rollback. No cross-product personal/client data by default.

Run: node scripts/group-snapshot.mjs
Test: node --test scripts/verify-group-registry.mjs

Evidence: 097047325fcfaf81cf75ee56213b7329cec395fe canonical source, 92e028cf63650b9f9cbaed4f6cc878d813bf4488 registry main, 02cd27e00fbc6343db76a0feae85bb5444fa1746 audio main. 26/26 deterministic policy assertions passed in the JavaScript tool runtime using the exact function bodies; Node test runner, application build, canonical CI, host/DB and browser tests remain pending. All release and runtime gates are UNVERIFIED. No credentials, production changes, payments, customer writes or external provider connections.
