# HRB P0 — Platform Owner MFA & Revocable Session Code Task

## Execution rule

Execute on repository `halavhrb-core/hrb-engine`, branch `agent/hrb-integrated-readiness-candidate`.
Do not work on `main`; do not deploy Production; do not write Production DB; do not expose secrets.
Before editing, read the current branch HEAD and all files named below. Do not assume this document's SHA is still HEAD if legitimate newer commits exist on the same branch.

## Why this is P0

The platform already has a modern server-side session design in `server/auth/sessions.ts`:
- access token: 30 minutes;
- refresh token: 7 days;
- every access token carries `sid` and is checked against the `sessions` table on every request;
- revoked/expired session, inactive user, role change or tenant change fails closed;
- refresh-token rotation/reuse detection exists.

However `server/_core/passwordLoginRoutes.ts` still creates an SDK cookie using `sdk.createSessionToken(..., ONE_YEAR_MS)`. That cookie is cryptographically signed but is not bound to a revocable `sessions` row and is valid for up to 365 days. `server/_core/context.ts` authenticates that SDK cookie before the modern access-token path. `server/routers.ts` logout clears the cookie but cannot invalidate a stolen copy server-side.

Platform-owner password login also has no second-factor requirement.

The branch already contains `server/auth/sessionCookies.ts`; use it as the single cookie helper rather than introducing another cookie system.

## Server state evidence

Read-only HRB705 preflight (n8n execution 27222) reported only variable-name presence, never values:
- `JWT_SECRET=PRESENT`
- `SMTP_HOST=MISSING`
- `SMTP_PORT=MISSING`
- `SMTP_USER=MISSING`
- `SMTP_PASS=MISSING`
- `SMTP_FROM=MISSING`
- `PLATFORM_OWNER_USER_IDS=MISSING`
- live release SHA: `d78cdbe2f8e5b5bbab6d897b563ccdd0492c4988`

Do not work around missing SMTP. Platform-owner MFA must fail closed with an explicit configuration/delivery error until an approved mail channel is configured.

## Required code changes

### 1. Modern cookie/session contract

Use `server/auth/sessionCookies.ts` to set:
- `app_session_id` (`COOKIE_NAME`) = modern DB-backed access token; HttpOnly; 30-minute cookie age; path `/`;
- `hrb_refresh_token` = refresh token; HttpOnly; 7-day cookie age; path `/api/auth`.

Secure/SameSite settings must remain safe for HTTPS and local test environments.

### 2. Password login must never mint the 365-day SDK session

In `server/_core/passwordLoginRoutes.ts`:
- remove runtime use of `ONE_YEAR_MS`, `sdk.createSessionToken`, and legacy SDK-session creation;
- ordinary active non-platform-owner accounts create a modern `createSession(...)` and `setSessionCookies(...)`;
- explicit platform owner (`isPlatformOwnerIdentity`) MUST NOT receive a session after password validation alone;
- after correct owner password, request a purpose-bound `login` OTP using the existing `requestOtp(...)` implementation;
- if OTP delivery is unavailable, fail closed (`MFA_DELIVERY_UNAVAILABLE` or equivalent) and issue no session;
- return a clear `mfaRequired: true`, `challenge: "email_otp"` response on successful first factor.

### 3. Password reset must revoke old sessions

After successful password reset:
- call `revokeAllUserSessions(user.id, ip)` before issuing any new session;
- for a platform owner, require a fresh `login` OTP after reset and issue no session until that OTP is verified;
- for non-owner accounts, issue a new modern DB-backed session.

Never auto-create a one-year SDK cookie after password reset.

### 4. OTP/OAuth/refresh must set both modern cookies

In `server/auth/router.ts`:
- successful `/verify-otp` must call `setSessionCookies`;
- successful `/refresh` must rotate and set both cookies;
- OAuth callback after `createSession` must set both modern cookies (not refresh-only);
- `/logout` must revoke the current DB session via refresh token or access-token `sid`, then clear both cookies;
- `/logout-all`, `/me`, and `/stats` should accept the verified modern cookie in addition to Authorization Bearer where appropriate.

Do not reintroduce unsigned/base64 identity handling.

### 5. Add access-token session revocation

In `server/auth/sessions.ts`, add a safe helper such as:
`revokeAccessTokenSession(accessToken, ipAddress?)`

It must:
- call the existing `verifyAccessToken`;
- get the signed, DB-verified `sid` and `userId`;
- mark only that session row revoked;
- record an audit event;
- return false on an unverifiable token.

### 6. Context must understand the modern cookie

In `server/_core/context.ts`:
- retain `sdk.authenticateRequest` temporarily for legacy OAuth compatibility only;
- if that fails, verify Authorization Bearer;
- then verify the current `COOKIE_NAME` (`app_session_id`) using `verifyAccessToken` and re-read the stored user row;
- keep legacy `hrb_session` only as a temporary compatibility read if currently required, never as an unsigned path;
- tenant membership remains derived server-side.

### 7. tRPC logout must revoke, not merely delete a browser cookie

In `server/routers.ts` `auth.logout`:
- obtain the access cookie;
- revoke its DB session when it is a modern access token;
- clear access, refresh and retired session cookies through the central cookie helper.

### 8. Login UI must handle password -> MFA

In `client/src/pages/Login.tsx`:
- when password login returns `mfaRequired: true`, transition to the existing OTP verification UI;
- do not call `onLogin` until OTP verification succeeds and the server has set modern HttpOnly cookies;
- show a truthful error when MFA delivery is unavailable;
- do not store access/refresh tokens in localStorage/sessionStorage.

### 9. Transparent refresh for easy use

The UI uses `trpc.auth.me` as the authority. Add a single safe refresh attempt when the 30-minute access cookie expires:
- POST `/api/auth/refresh` with credentials;
- server rotates refresh token and resets the modern access cookie;
- refetch `auth.me`;
- no loop on invalid/expired refresh token;
- after failure, show normal logged-out state.

This preserves easy daily use while keeping access tokens short-lived and revocable.

## Required regression tests

Add/extend tests so they fail if any of the following returns:
- `ONE_YEAR_MS` or `sdk.createSessionToken` in password login/reset runtime code;
- platform-owner password success issuing a session before MFA;
- absence of `requestOtp(..., "login", ...)` for owner password login;
- OTP/OAuth/refresh setting only a refresh cookie and no access cookie;
- logout only clearing cookie without DB revocation;
- context ignoring `COOKIE_NAME` modern access token;
- Login UI calling `onLogin` before owner MFA completion;
- tokens being stored in browser localStorage/sessionStorage as session authority.

Also preserve existing auth bypass tests.

## Required execution

Use only a disposable PostgreSQL fixture / non-production environment.

Run at minimum:

```bash
pnpm check
pnpm vitest run server/auth/auth.test.ts server/auth/loginBypass.test.ts server/auth/platformOwner.test.ts
bash scripts/run-isolated-acceptance.sh
```

The repository-owned acceptance script must end with:
- migrations PASS
- runtime schema contract PASS
- typecheck PASS
- all test files/tests PASS
- zero failed
- zero pending/skipped unless a newly documented justified external-only test exists.

## Evidence files

Create/update:
- `docs/operations/OWNER_AUTH_SESSION_EVIDENCE.md`
- `docs/operations/REAL_DATA_REMAINING_GATES.md` if it exists; otherwise create it.

Evidence must state actual commands, exit codes/results, branch SHA, and explicitly distinguish code-level PASS from live SMTP/MFA E2E.

## Do not fabricate live MFA E2E

Because HRB705 currently reports SMTP variables MISSING, code-level MFA may PASS while live OTP delivery remains BLOCKED. Report that honestly.

Do not insert an OTP bypass, dev code, fixed OTP, log OTP values, or weaken `sendOtpEmail` fail-closed behavior to make tests pass.

## Final response format

Return only:

`BASE_SHA=<sha>`
`RESULT_SHA=<sha>`
`PASSWORD_365D_SESSION_REMOVED=PASS|FAIL`
`DB_BACKED_SESSION_COOKIE=PASS|FAIL`
`OWNER_PASSWORD_MFA_CODE=PASS|FAIL`
`PASSWORD_RESET_REVOKES_SESSIONS=PASS|FAIL`
`LOGOUT_REVOCATION=PASS|FAIL`
`AUTO_REFRESH=PASS|FAIL`
`AUTH_TESTS=<passed>/<total>`
`FULL_TESTS=<passed>/<total>`
`TYPECHECK=PASS|FAIL`
`LIVE_SMTP_MFA_E2E=BLOCKED_CONFIG|PASS|FAIL`
`PRODUCTION_CHANGES=NONE`
`USER_ACTION_REQUIRED=<NONE or exact one action>`

Do not stop at the first independent test failure; fix code defects and rerun. Do not deploy or merge.