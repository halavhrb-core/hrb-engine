# HRB705 — Microsoft + Google Maps Runtime Linking Checkpoint

**Updated:** 2026-08-11  
**Repository:** `halavhrb-core/hrb-engine`  
**Branch:** `hrb-phase3-orchestration`  
**Production:** `https://hrb.it.com`  
**Server:** `HRB705`  
**Database:** PostgreSQL only  
**Status:** `PARTIAL — PLATFORM HEALTHY; MALFORMED EXTERNAL VALUES IDENTIFIED; FAIL-CLOSED UX UPDATED`

## 1. Confirmed objective

The objective is one canonical path: GitHub branch → tested release → HRB705 → `https://hrb.it.com`, with Microsoft OIDC/PKCE owner login and Google Maps tracking, without alternate branches, databases, domains, or secret exposure.

Acceptance still requires:

1. Microsoft start redirects to Microsoft.
2. Callback creates an HRB session and authorized owner/admin reaches `/admin/platform`.
3. Tracking renders Google Maps from the deployed browser build.
4. Git SHA equals deployed SHA and PostgreSQL/services/public routes pass.

## 2. What was actually wrong

The linking problem was not missing product code. The canonical branch already contains Microsoft OIDC/PKCE, PostgreSQL `oauth_providers`, owner/admin routing, mobile owner access, `MapView`, and separate browser/server Maps configuration.

The external values staged on HRB705 were later audited by shape without printing their contents:

- `MICROSOFT_CLIENT_ID`: **present but malformed** — not a UUID.
- `MICROSOFT_TENANT_ID`: valid UUID shape.
- `MICROSOFT_CLIENT_SECRET`: present and valid non-empty shape.
- `VITE_GOOGLE_MAPS_BROWSER_KEY`: **present but malformed** — not a valid `AIza...` browser-key shape.
- `GOOGLE_MAPS_SERVER_API_KEY`: valid Google-key shape.

This corrects the earlier interpretation that the browser value was merely missing/empty. A successful “saved” prompt had only proved that input was written; it had not proved that the copied value was the correct credential.

## 3. Automatic recovery attempts

Recovery was attempted locally on HRB705 without exposing values:

- Microsoft client text was scanned for UUID candidates, excluding the known tenant ID.
  - `NON_TENANT_UUID_CANDIDATES=0`
  - `MICROSOFT_CLIENT_ID_NORMALIZED=NO`
- Google browser text was scanned for Google API-key candidates.
  - `BROWSER_CANDIDATES=0`
  - `VALID_BROWSER_CANDIDATES=0`
  - `GOOGLE_BROWSER_KEY_NORMALIZED=NO`

Therefore neither missing external value can be derived safely from the corrupted text. Guessing is prohibited.

The remaining exact external values are:

1. Microsoft **Application (client) ID / معرّف التطبيق (العميل)** from the existing HRB App Registration in the correct Work/School Microsoft Entra directory.
2. Google **Browser API Key / مفتاح API للمتصفح** from the existing `HRB Web Maps / خرائط الويب HRB` credential, restricted to approved HRB HTTP referrers.

Do not paste either value into chat or GitHub. Enter both only through the root-only HRB705 helper:

`/opt/hrb-ops/hrb-secure-resume-input.sh`

## 4. Code hardening added 2026-08-11

### Google Maps

`client/src/components/Map.tsx` now validates the browser key before creating any Google script URL.

- Missing value → safe “not configured” state.
- Malformed value → explicit safe “configuration exists but is invalid” state.
- A malformed value is not sent to Google.

Implementation commit: `8295272813123ff1f5a28af37082735c9ddbcce2`.

### Microsoft

Microsoft policy now converts readiness blockers to safe operator-facing Arabic messages without echoing IDs or secrets.

Examples include:

- invalid Application (client) ID;
- invalid Tenant ID;
- missing Client Secret;
- invalid redirect URI;
- missing OIDC scopes.

The public login-readiness procedure returns these sanitized reasons instead of a generic “not ready” result when provider configuration exists.

Implementation commits:

- `2b1f22d82a13903afe0f1d9afd39ff9206221105`
- `8545b732cc36f5934269b8bfe0a6b2fd003ba797`
- `645dd40995cfa4c69ff09ed00195176dae402357`

Maps regression coverage commit:

- `fa1a9a961e77f177273d6c9873f908eb472716cd`

## 5. Verified gates on HRB705

Exact code head `fa1a9a961e77f177273d6c9873f908eb472716cd` passed:

- frozen install: PASS;
- TypeScript: PASS;
- focused Microsoft/Maps/auth/privacy tests: PASS;
- PostgreSQL contract detector tests: PASS;
- PostgreSQL-only contract: PASS;
- production build: PASS.

The repository-wide `pnpm test` command additionally reached unrelated legacy BND-30→45 database tests and stopped because those tests require a test database (`TRPCError: DB unavailable`). This is an environment/test-fixture blocker, not a failure in the Microsoft/Maps changes. Production database credentials were deliberately not injected into the test suite because tests such as `dlq.seed` can write data.

## 6. Deployment control hardening

n8n workflow `HRB — Canonical GitHub Auto Deploy` (`cbTlesFIBQVsClM5`) was upgraded and its new version published active on 2026-08-11.

It now gates deployment with:

- frozen dependency install;
- TypeScript;
- focused auth/privacy/Microsoft/Maps tests;
- PostgreSQL contract tests and enforcement;
- production build;
- PostgreSQL container health;
- atomic release switch;
- backend/frontend service health;
- public HTTP within the deployment verification window;
- public bundle parity;
- critical route checks;
- final deployed SHA parity.

A real rollback handler now restores the previous release and restarts services if any post-switch gate fails.

## 7. Current runtime state before final deployment of this checkpoint

Latest confirmed baseline before the 2026-08-11 code chain:

- deployed release SHA: `943c1c19470c96a62e874ee02a79a3c7b599aa06`;
- backend: active;
- frontend: active;
- `/`: HTTP 200;
- `/login`: HTTP 200;
- `/admin/platform`: HTTP 200;
- `/sectors/logistics/tracking`: HTTP 200;
- Microsoft start: HTTP 503, intentionally fail-closed while external configuration is invalid;
- owner route exists in deployed assets;
- Google Maps loader was absent from that deployed build because no valid browser key was available at build time.

## 8. Remaining blockers

### P0 — Microsoft Application (client) ID

The stored value is not a UUID and contains no recoverable alternate UUID. Retrieve the exact Application (client) ID from the existing HRB App Registration in the correct Microsoft Entra Work/School directory.

Do **not** use:

- Directory (tenant) ID;
- Object ID;
- an application ID shown in an unrelated Microsoft error page;
- a personal Microsoft directory ID.

### P0 — Google Maps browser key

The stored value is not a valid Google browser-key value and contains no recoverable `AIza...` candidate. Retrieve the existing browser credential value from Google Cloud Credentials; do not substitute the server key.

### P1 — Google server APIs

The separate server key is valid in shape but `HRB_GOOGLE_MAPS_SERVER_ENABLED` must remain closed until only the required server APIs/restrictions are verified.

### P1 — full-suite test fixture

Legacy BND tests need an isolated disposable PostgreSQL test database/fixture. Production PostgreSQL must not be used to make those tests green.

## 9. Final resume sequence

1. Retrieve the two exact external values from their existing control planes.
2. Run `/opt/hrb-ops/hrb-secure-resume-input.sh` on HRB705 and enter them there only.
3. Verify sanitized readiness — no values printed.
4. Persist the Microsoft provider row in PostgreSQL only after the IDs pass validation.
5. Build the browser release with the validated browser key.
6. Run the published canonical deploy workflow.
7. Verify remote SHA = deployed SHA, PostgreSQL READY, services active, public routes and bundle parity.
8. Verify Microsoft redirect/callback/owner session end-to-end.
9. Verify Google Maps browser render end-to-end.
10. Keep the server Maps gate closed until server-side API tests pass.

## 10. Engineering judgment

`NOT E2E COMPLETE — ROOT CAUSE IS NOW PRECISELY IDENTIFIED`

The platform code and owner routes are present. The two blocking external values are not merely absent; the staged copies are malformed and cannot be safely reconstructed. HRB now fails closed and reports the configuration problem more precisely. The correct next external action is retrieval of the existing Microsoft Application (client) ID and existing Google browser API key — not creation of an alternate tenant, app, branch, or key architecture.
