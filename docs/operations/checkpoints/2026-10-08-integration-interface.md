# HRB integration interface continuity — 2026-10-08

Resumed HRB-INTEGRATIONS-DASHBOARD-WIRING-20260829 on canonical source 047060a58ef4d4bc13eef86af34a3c4937a04232.

## Observed live behavior
The signed-in platform owner can open /admin/platform and /admin/integrations. The latter advertises /accounting and /hr/employees as shortcuts. Clicking /accounting produced the scope-denial screen ("غير مصرح بالدخول"). Existing tenant authorization is correct; the owner catalog shortcuts were wrong.

## Implemented
- Owner catalog shortcuts now use existing owner destinations for content, AI configuration, institutions, templates and agents. Tenant business shortcuts remain unchanged.
- Owner Hik-Connect guidance returns to institution administration without advertising tenant camera or support routes.
- Connector selection follows the URL search parameter, including router history changes; closing removes the parameter. The selected setup scrolls into view.
- Unknown connector links and zero-result searches provide explicit recovery.
- Owner catalog cards display setup guidance rather than invented tenant connection state. Action rows wrap on narrow screens.
- No authentication, admission, provider execution, data schema or external publication capability was changed.

## Validation
35 tests across five suites PASS: integration routing, owner isolation, enterprise navigation, camera setup rendering and integration page rendering. TypeScript syntax transpilation of all six changed source/test files PASS. Full repository typecheck/build/PostgreSQL/CI are pending for the new commit; previous canonical CI on 047060a58 passed. No changed dependency or test-runner configuration is shipped.

## Access and release limits
Both HRB n8n account links returned -32603 Internal error during read-only workflow inventory. Direct repository clone was unavailable; GitHub connector reads and Git objects are used. Production deployment and exact live SHA parity are not verified. The live owner browser observation proves the original issue, not installation of this candidate. Provider authorization, synchronization, messaging, live video and social publication are not claimed.

## Remaining
Require fresh canonical CI, resume the established HRB705 safe deployment path with backup/rollback, verify exact deployed SHA and re-test owner/tenant navigation in the browser. Preserve customer isolation and existing services.

## Verification closure
Canonical CI 37715562905 PASS for application commit 449acb5c72fa7191b68122f9e40bf42a6e9eb040, including full quality, PostgreSQL backup/disposable restore and production build. Security/tenant/identity workflows also PASS. A clean detached release worktree was prepared on HRB705 without modifying the dirty development checkout. Active runtime is 047060a58ef4d4bc13eef86af34a3c4937a04232; hrb-platform/frontend are active.

Automatic approval review rejected running deploy-canonical-safe.sh because it stops production services, backs up/applies migrations and changes the live release without trusted explicit user approval for this specific mutation. The script did not run. Do not bypass rejection through an alternative launcher. Source work is verified; production and installed-browser validation remain pending explicit owner approval. No service, database, credential, DNS or provider operation was changed.
