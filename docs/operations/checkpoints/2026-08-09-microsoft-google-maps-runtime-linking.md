# HRB705 — Microsoft + Google Maps Runtime Linking Checkpoint

**Date:** 2026-08-09  
**Repository:** `halavhrb-core/hrb-engine`  
**Branch:** `hrb-phase3-orchestration`  
**Production:** `https://hrb.it.com`  
**Server:** `HRB705`  
**Status:** `PARTIAL — LOGIN STABILITY DEPLOYED; MICROSOFT/MAPS EXTERNAL INPUT STILL BLOCKED`

## 1. Objective reconstructed

The original operational objective was not simply to create OAuth or Maps code. It was to make the canonical GitHub branch, the HRB705 runtime, the public domain, PostgreSQL configuration, Microsoft identity, Google Maps, owner RBAC, and the deployed asset set become one verifiable production path.

Required end state:

1. Microsoft is the canonical login path for HRB.
2. Microsoft callback creates an HRB session and redirects an authorized owner/admin to `/admin/platform`.
3. Owner quick access is visible on mobile for `admin` and `owner` roles.
4. `/sectors/logistics/tracking` renders the real Google Maps component from the deployed build.
5. Browser Maps key is compiled into the Vite build; server Maps key stays server-side.
6. Git branch SHA, release SHA, served assets, PostgreSQL provider configuration, service state, and public URL are proven together.

## 2. Repository implementation confirmed

The current branch contains:

- Canonical login entrypoint: `/api/auth/oauth/microsoft`.
- Microsoft OIDC/PKCE policy and callback logic.
- PostgreSQL-backed `oauth_providers` management.
- Owner quick-access component allowing both `admin` and `owner`, including mobile display.
- Tracking page using `MapView` instead of a placeholder-only page.
- Browser map loader using `VITE_GOOGLE_MAPS_BROWSER_KEY` and optional `VITE_GOOGLE_MAPS_MAP_ID`.
- Server Maps adapter requiring `GOOGLE_MAPS_SERVER_API_KEY` and the explicit gate `HRB_GOOGLE_MAPS_SERVER_ENABLED=true`.

## 3. External configuration completed by the owner

### Microsoft Entra

The owner retrieved and entered locally on HRB705:

- Application (Client) ID.
- Directory (Tenant) ID.
- Client Secret value.

The values were stored locally and were not placed in GitHub or chat.

### Google Cloud

The owner created/configured:

- Browser API key for HRB web Maps, restricted by HTTP referrers.
- Separate server API key, restricted to source IP `209.74.88.63`.

The server key was initially created with a temporary/insufficient API restriction and must be corrected before enabling the server Maps gate.

## 4. Local secret storage state

Expected file:

`/root/.hrb-link-secrets`

Expected mode:

`0600`

Expected variable names:

- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_TENANT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `VITE_GOOGLE_MAPS_BROWSER_KEY`
- `GOOGLE_MAPS_SERVER_API_KEY`
- optional `VITE_GOOGLE_MAPS_MAP_ID`

The Microsoft values reported `MICROSOFT_SAVED`.
The browser key step reported `GOOGLE_BROWSER_SAVED`.
The server key step reported `GOOGLE_SERVER_SAVED`.

However, the first runtime-application script stopped with:

`ERROR=MISSING_VITE_GOOGLE_MAPS_BROWSER_KEY`

Most likely cause: the hidden browser-key prompt accepted an empty value. The earlier save command reported success without validating non-empty content. Therefore the browser key must be re-entered or normalized, while preserving Microsoft and the server key.

## 5. Exact stop point and partial-change analysis

The failed application script validated all required variables before:

- creating the systemd drop-in;
- writing/updating the Microsoft provider row;
- restarting `hrb-platform.service`;
- enabling Microsoft;
- rebuilding the Vite frontend.

Therefore this failure should be treated as fail-closed. No successful runtime application was proven by that attempt.

## 6. Deployment baseline previously proven

A previous production release was verified with:

- `hrb-platform.service = active`;
- local HTTP `200`;
- public HTTPS `200`;
- matching SHA-256 for local, public, and release `index.html`.

That proves the domain/reverse-proxy/service chain can serve a release correctly. It does **not** prove that the current branch head and newly supplied Microsoft/Maps settings are deployed.

## 7. Current blockers

### P0 — Browser Maps key is missing/empty in the local environment file

The key must be entered again with validation and saved atomically.

### P0 — Current branch is not yet proven as deployed

The public release must be rebuilt from the current `hrb-phase3-orchestration` head with the browser key present at build time.

### P0 — Microsoft provider not yet proven live

Required proof:

- provider row exists in PostgreSQL;
- `is_enabled=true` only after secret readiness;
- `/api/auth/oauth/microsoft` returns a Microsoft redirect;
- callback returns a valid HRB session;
- owner account resolves to `admin`/`owner` and redirects to `/admin/platform`.

### P1 — Google server key API restrictions are incomplete

Before setting `HRB_GOOGLE_MAPS_SERVER_ENABLED=true`, restrict the server key to only the APIs actually used by the server adapter. The current adapter calls server-side geocoding, directions, distance matrix, places, and time zone endpoints. Legacy endpoints must be reviewed/migrated where Google requires newer services.

### P1 — Owner identity mapping

The owner email must exist either:

- as an existing `admin` user in PostgreSQL; or
- in `OWNER_MICROSOFT_EMAILS` on HRB705.

No secret value or owner email should be committed to GitHub.

### P0 Security — repeated failed SSH logins

Server screenshots showed a high number of failed SSH login attempts. This is independent of OAuth/Maps and requires a security hardening task: key-only authentication, disabling password login where operationally safe, Fail2ban/rate limiting, firewall allowlisting or VPN/Tailscale ingress, and audit of successful source IPs. No SSH change is included in this checkpoint.

## 8. Resume sequence

1. Repair only `VITE_GOOGLE_MAPS_BROWSER_KEY`, validating non-empty input.
2. Recheck all five required variable names without printing values.
3. Create/read the systemd environment drop-in and restart only after readiness passes.
4. Upsert Microsoft provider configuration into PostgreSQL with redirect URI:
   `https://hrb.it.com/api/auth/microsoft/callback`.
5. Build a clean release from the current remote branch with the browser key available during `pnpm build`.
6. Switch `/opt/hrb-engine-current` atomically and restart the service.
7. Verify:
   - service active;
   - local/public HTTP 200;
   - public/build asset hashes match;
   - Microsoft start endpoint redirects;
   - owner callback reaches `/admin/platform`;
   - tracking page loads Google Maps without fallback.
8. Keep the server Maps gate closed until the server key API restrictions are corrected and server-side calls pass.
9. Record release SHA, branch SHA, public asset SHA, and test timestamps.

## 9. Acceptance criteria

Do not mark complete until all are true:

- `REMOTE_BRANCH_SHA = DEPLOYED_RELEASE_SHA` or an explicitly documented build commit.
- `hrb-platform.service = active`.
- local and public `index.html` hashes match the release.
- Microsoft start endpoint returns a redirect to Microsoft.
- real Microsoft callback creates an HRB session.
- owner/admin is redirected to `/admin/platform` and owner quick access is visible on mobile.
- tracking page loads the real map from Google in the browser.
- browser key is absent from server logs and Git history except as expected inside compiled client assets.
- server key never appears in client assets.
- server Maps calls remain fail-closed until their API restrictions and tests pass.

## 10. Current engineering judgment

`INCOMPLETE`

The product code for Microsoft canonical login, owner mobile access, and the real map view is present on the canonical branch. External credentials were collected, but the runtime application stopped safely because the browser Maps value was missing or empty. The next action is a targeted repair of that one value followed by clean build/deploy and end-to-end proof. No reconstruction from zero is required.

## 11. Runtime login-disappearance incident — 2026-08-09

A live audit showed that the public HTML and static assets were stable; the disappearing page was a client-routing defect, not an intermittent origin failure. The SPA did not register `/login`, so server fallback returned the app shell and Wouter rendered `NotFound` after hydration. Protected navigation also attempted the Microsoft entrypoint before the provider was ready.

The fix is deployed at Git SHA `8fa2e86d6bccee302318bf564aca33fbe187de39` in release `/opt/hrb-engine-releases/hrb-unified-20260809T123813Z-8fa2e86d6bcc`. Frozen install, TypeScript, PostgreSQL contract, focused tests, build, local/public health, index hash parity, and JS/CSS MIME checks all passed. Public `/login` returns HTTP 200.

Microsoft OAuth is still not live: the start endpoint remains HTTP 503 and the required production external configuration is incomplete. This is intentionally fail-closed and must not be reported as Microsoft E2E success.
