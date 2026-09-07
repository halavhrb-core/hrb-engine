# HRB FIB migration checkpoint — 2026-09-07

## Scope

Owner requested a material upgrade from request-driven HRB to `HRB FIB`: proactive business operations that sense signals, build tenant-scoped context, recommend the next best action, execute only safe/reversible actions automatically, require approval for sensitive effects, preserve evidence, and measure outcomes.

`FIB` is currently the owner-selected product stage/codename. No authoritative business expansion of the acronym was found in canonical source or connected documents; do not invent one until the owner fixes the commercial name.

## Canonical identity preserved

- Repository: `halavhrb-core/hrb-engine`
- Delivery branch: `hrb-phase3-orchestration`
- URL: `https://hrb.it.com`
- Server: `HRB705`
- Database: PostgreSQL only
- No `main` merge, no DNS change, no alternate database/domain, no real-data transfer.

A temporary `feature/hrb-fib-control-plane` branch was created before the repository execution rule was re-read. It is not used for implementation or delivery and must not become a parallel source. All effective FIB source changes are on the canonical delivery branch.

## Canonical source changes

1. `d1179033cf997a6c3abf9db4aeef2d48da7d1cfd`
   - Added `config/hrb-fib.yaml` as the source contract for FIB behavior, model availability by surface, team connector parity, safety gates, and shared control-plane identities.

2. `a978d6a7c34a1d78230fe6a762f5390be9a72a0f`
   - Upgraded the existing sovereign `/command` experience to `HRB FIB` instead of creating a parallel route.
   - Makes the operating loop visible: detect -> understand -> decide -> execute/escalate.
   - Preserves platform-owner / tenant separation and sensitive-action approvals.

3. `e20076ce273f200081a73bb6a8bf04e04608f030`
   - Added `server/hrb-fib-command-center.contract.test.ts`.
   - Locks FIB into the existing owner command surface, checks the proactive loop, prevents a parallel `/fib` route, and prevents browser-local secret/state storage.

Current canonical head at checkpoint time: `e20076ce273f200081a73bb6a8bf04e04608f030`.

## n8n FIB control-plane activation

Existing `HRB MASTER ORCHESTRATOR — Specialist Control Plane` was upgraded in place and renamed:

`HRB FIB MASTER ORCHESTRATOR — Proactive Business Control Plane`

Published active version:

`a1920aaa-ba99-45e0-81b6-9c784183c00c`

Existing safe scheduled readiness sensing remains every 15 minutes. The workflow now persists the readiness signal into the FIB operating model without performing a production mutation.

First requested production-mode orchestration run after FIB publication: execution `28629`. It started successfully from the tool surface, but the current n8n gateway did not expose execution-read functions afterward. Do not convert this into a PASS until its execution receipt is independently readable.

## New FIB control tables

Created in the existing HRB n8n project; they are control-plane persistence, not a replacement customer database:

- `HRB_FIB_Event_Inbox` (`Ph8UMqFjnO3haKyC`)
- `HRB_FIB_Context_Snapshot` (`e3dh7Smq5ohKabOC`)
- `HRB_FIB_Decision_Ledger` (`0pkKLXaA0IEMmhqs`)
- `HRB_FIB_Action_Receipt` (`U3sE7jWCe7iMPFsp`)
- `HRB_FIB_Outcome_Value` (`xvU5NmomkjVJ7XYV`)
- `HRB_FIB_Tenant_Health` (`VvGbMJl06R5QJriJ`)
- `HRB_FIB_Migration_Status` (`9HZeiHzuPtu3Tg0Q`)

Existing reused tables include proactive signals, action queue, tenant automation budget, connector registry, model routing, service catalog, authorization policy, and approval audit.

## Model routing state

ChatGPT workspace model availability and n8n/API credential availability are separate surfaces.

- Current ChatGPT conversation reports GPT-5.6 Sol.
- n8n OpenAI credential currently verified `gpt-5.6-luna` as the strongest visible 5.6 model on that credential.
- FIB policy is strongest *verified* model per surface; GPT-5.6 Sol/GPT-6 must not be sent through the n8n credential until the credential actually exposes them.
- Existing independent review remains DeepSeek + Claude for sanitized tasks.

## Connector state

Connected/usable ChatGPT surfaces include GitHub, HRB n8n, Stripe, HubSpot read surface, Slack, Gmail, Outlook, Google Drive, SharePoint, Calendar, Linear, Replit and related team tools.

Twilio Developer Kit is connected as a ChatGPT development capability, but no Twilio runtime credential exists inside n8n yet. It is not a live HRB messaging/OTP executor until a scoped credential is added and verified.

Control Plane connection was requested after FIB activation to improve container/log/metrics/deployment diagnostics. Treat it as pending until the connector is confirmed available to the current workspace.

## Stripe state

Stripe design is sandbox-first. Billing may become source-of-truth for subscription state while HRB retains tenant entitlement and automation-quota enforcement. Live financial mutation remains approval-gated.

## Migration stages

- S0 canonical baseline: COMPLETE
- S1 FIB control data: COMPLETE
- S2 read-only proactive sensing: ACTIVE, execution receipt pending independent read
- S3 recommendation mode: FOUNDATION READY; business source feeds still need runtime bindings
- S4 low-risk automatic actions: PARTIAL; service-specific idempotent executors still needed
- S5 sensitive approval path: READY at governance layer; live external financial/government execution intentionally not admitted
- S6 outcome learning: SCHEMA READY; needs real safe-action receipts
- S7 production admission: NOT COMPLETE

## Production gate

GitHub Actions were triggered for canonical head `e20076ce...`. At checkpoint creation they were still pending. No production success may be claimed until required CI is green and a canonical deployment receipt proves at minimum:

- exact deployed SHA parity
- backup PASS
- migrations PASS
- PostgreSQL PASS
- services active
- tenant isolation PASS
- public route PASS
- rollback readiness/result

## Next continuation

1. Read GitHub Actions for `e20076ce...`; fix any failure on canonical only.
2. Confirm Control Plane connection and use it only as an observability/deployment diagnostic surface, not a new HRB source.
3. Add a scoped Twilio runtime credential to n8n before enabling OTP/messaging workflows.
4. Wire business-domain event producers into FIB Event Inbox through internal/subworkflow boundaries: finance, supplier, inventory, logistics, CRM/support, subscription and platform operations.
5. For each automatic action, require tenant scope, entitlement/quota, idempotency key, reversible semantics when possible, action receipt and outcome measurement.
6. After green source/runtime gates, use the existing canonical HRB705 deployment path under standing authorization and require the final deployment receipt before calling HRB FIB production-complete.
