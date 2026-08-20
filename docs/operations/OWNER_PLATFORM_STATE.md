# HRB Owner Platform State

**Authority:** CANONICAL_RUNTIME_EVIDENCE  
**As of:** 2026-08-20 (Asia/Riyadh)  
**Repository:** `halavhrb-core/hrb-engine`  
**Branch:** `hrb-phase3-orchestration`  
**Production:** `https://hrb.it.com` / HRB705  

> This document is the first source for owner-agent questions about the current platform. Older operational notes and the historical task ledger are not current runtime truth when they conflict with this file. Deployment SHA parity is always verified separately by the canonical release gate.

## 1. Platform owner and administrative authority

- `ferad@halavhrb.com` is the single global HRB platform-owner identity.
- Production user identity is unique (`owner_account_count=1`), active, Microsoft-authenticated, and has DB role `admin`.
- Production owner user id is `1`, and `PLATFORM_OWNER_USER_IDS` is restricted to that id.
- `OWNER_MICROSOFT_EMAILS` is restricted to `ferad@halavhrb.com`.
- Production enforcement on 2026-08-20 verified exactly one `admin` and zero other admin users.
- HRB's current DB role model is intentionally `user | admin`. "Owner / developer" is a global platform capability enforced by immutable owner identity plus `platformOwnerProcedure`; it is not a second tenant-admin role.
- Tenant administrators must never inherit platform-owner agent or global platform-control privileges.

## 2. Microsoft sign-in for HRB users

Current runtime state:

- Microsoft OAuth provider: **ENABLED**.
- Organizational Microsoft accounts: **ALLOWED**.
- Personal Microsoft accounts: **ALLOWED**.
- Microsoft OAuth start endpoint returns the expected redirect and the platform remains active.
- Microsoft sign-in is an authentication mechanism, not a role grant.
- Only an already-provisioned, active HRB user whose email matches the Microsoft identity may sign in.
- Unknown Microsoft accounts are rejected rather than auto-created.
- A Microsoft user keeps the HRB role already assigned in the HRB database. Microsoft login never promotes a regular user to `admin`.
- At the 2026-08-20 production check there were no active regular (`user`) accounts yet, so user-login enablement is ready for provisioned users but there is no existing regular-user E2E login receipt to claim.

Do not report Microsoft OAuth as unset, disabled, or missing. Those statements in older notes are superseded.

## 3. HRB owner agent

- The private source-bound agent API is restricted server-side with `platformOwnerProcedure` for asking questions, listing private agents, runtime status, and agent health.
- The owner agent remains evidence-bound by `HRB_SOURCE_BOUND_V1`; it does not use public web/model memory as operational truth.
- Safe Runtime status is returned separately from source evidence and contains booleans/states only; no credential values are returned.
- The owner console is the control point for platform diagnosis. The same question is prefilled into the audited Owner Execution Workspace after the evidence answer.
- A regular tenant `admin` is not sufficient for the owner-agent API.
- The owner agent is the primary orchestration interface, but it does not bypass explicit approval, privacy, tenant isolation, real-data admission, or destructive-operation controls.

## 4. Owner execution channel

Current runtime state:

- Owner execution request storage, receipts, retry state, audit trail, READ_ONLY class, and EXECUTION approval class exist in HRB.
- Production `HRB_OWNER_EXECUTION_ENABLED=false` intentionally.
- Reason: the tested n8n Cloud production webhook ingress returned HTTP `403` even when tested without an Authorization header. Therefore n8n dispatch is **NOT E2E PROVEN** and must not be advertised as execution-ready.
- Temporary n8n owner-webhook nodes created for that test were removed after the failed E2E and the control-plane workflow was republished cleanly.
- The UI may register an owner request and approval, but outbound dispatch remains disabled until the channel is independently proven.
- Unsupported or sensitive execution paths fail closed.
- Do not set Microsoft, GitHub, HRB705, Google/Gemini execution flags merely because login/API credentials exist; every executor needs its own proven server-side channel.

## 5. Microsoft execution vs Microsoft login

These are separate capabilities:

- **Microsoft login:** READY for provisioned users as described above.
- **Microsoft Graph / service execution by the HRB owner agent:** NOT YET CONNECTED/PROVEN. `HRB_MICROSOFT_EXECUTION_ENABLED` must remain false/unset until an explicitly approved execution credential and E2E receipt exist.

Never tell the owner to recreate Microsoft OAuth just because Graph execution is not ready.

## 6. Google Maps

- Browser Google Maps path: **PASS / operational** from the latest production acceptance evidence.
- Server-side Google Maps gate: **CLOSED INTENTIONALLY / NON-BLOCKING**.
- The optional existing server-key probe previously returned `REQUEST_DENIED`; therefore server geocoding must not be enabled until a valid server-restricted key is proven.
- Do not describe Google Maps as globally broken: browser Maps and server Maps are separate gates.

## 7. Production and data admission

- HRB production services and public root/login were active/HTTP 200 at the latest owner-policy check on 2026-08-20.
- PostgreSQL is the authoritative database.
- The real-data platform gate has been approved at platform level, but actual owner/customer data writes still require active `owner_data_admissions` and all tenant/privacy controls.
- No authorization in this document permits destructive migrations, final deletion, arbitrary secret rotation, government/financial production connections, or uncontrolled real-customer data transfer.

## 8. What is actually missing now

Direct owner-agent execution gap:

1. Resolve the n8n Cloud webhook-ingress `403`, then obtain a successful read-only E2E receipt before re-enabling `HRB_OWNER_EXECUTION_ENABLED`.
2. Keep Microsoft login available for provisioned regular users; create/activate regular HRB user accounts through the normal HRB user lifecycle when real users are ready. Do not make them admins merely to use Microsoft.

Independent integration work:

- Microsoft Graph/action execution remains unproven and is separate from Microsoft login.
- Optional Google Maps server-side execution remains intentionally off until a valid server-restricted key is proven.

## 9. Supersession rule

For current-state questions, this file supersedes conflicting runtime claims in older sections of `CURRENT_STATE.md` and historical entries in `TASK_LEDGER.json`. Historical files remain useful as evidence of past work but must not be treated as the current runtime state.
