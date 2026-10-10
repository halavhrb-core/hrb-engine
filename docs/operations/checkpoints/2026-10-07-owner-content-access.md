# Owner content route correction — 2026-10-07

## Evidence and diagnosis
- User screenshot shows a generic RouteGuard denial with global-owner footer; pathname not visible.
- Narrow owner allow-list configuration contains owner id 1; stored matching account remains active/admin. No token, cookie, password or broad environment was extracted.
- Actual checkRouteAccess permits all five original footer paths for this owner configuration; exact /sectors/ai rejects the owner. Cannot infer that every user-reported destination shares this cause.
- Browser request to https://hrb.it.com/admin/platform failed ERR_BLOCKED_BY_CLIENT. No authenticated browser session was fabricated.

## Candidate behavior
- Owner-only /admin/platform/content reuses LanguageTool and Sharp/FFmpeg workbench for HRB's manually supplied content.
- New platformContent RPCs enforce the explicit owner allow-list plus admin role. Inputs cannot supply tenant id. Processing/audit scope is always platform, including legacy customer association on the stored owner.
- Existing tenant /sectors/ai RPC, legal admission, module and preparation permissions remain unchanged.
- modules.canAccessRoute returns owner-only replacement of the old exact AI root; RouteGuard redirects before mounting the tenant component.
- Owner home/footer expose content tools; provider configuration remains available in the menu/content page.
- Permission denial includes home recovery instead of a terminal card.

## Verification
TypeScript PASS; 53 focused tests PASS. Added disposable PostgreSQL actual-tool tests for owner scope, all footer routes, the mistaken-link replacement, tenant unchanged access, actual text/image/video and audit isolation. Full canonical gates/deployment are pending; no live user/mobile success is claimed.

## Boundaries
No privilege/database/credentials change. No external content generation, social posting, messaging, paid upgrades or customer records are accessed by the new surface.

## Verified deployment
Application release 2570c16ff466332df66afa5bd6a518b33f70c244: canonical deploy PASS, TypeScript/build PASS, 1069 PostgreSQL tests across 182 files PASS without skips. Actual owner local-tool and all original footer RPC checks PASS. Public /admin/platform/content 200, public content asset matches release SHA-256, anonymous owner text/media RPCs deny 403, hrb-platform/hrb-frontend active. See ../evidence/OWNER_CONTENT_RELEASE_20261007.json. Real mobile session still unverified; do not claim every screenshot failure resolved. This final checkpoint is a documentation-only commit, not a second application release.
