# Social connection acceptance — 2026-10-12
Continuation of HRB-CONNECTIONS-20261005 and HRB-DIRECT-SOCIAL-LINKS-20261005.
Canonical base: d179f2415cf02e51461b7a745820b5e5c7bc5712. Production initially 71c53bfde.
## Concrete behavior
Provider-portal setup previously redirected a tenant out of HRB before the setup could be reviewed. Setup now remains inside the existing /integrations surface; opening the provider is an explicit separate link in a new tab. Actual Microsoft OAuth remains separate. Added Snapchat to the shared owner/tenant catalog and official service link; no parallel route/table or admission change.
No click, stored source alias or successful HTTP response is represented as OAuth, synchronization, outbound delivery or publishing.
## Validation
TypeScript and production build PASS. 31 focused rendering/routing/credential-policy tests PASS. Ten actual disposable PostgreSQL persistence/isolation tests PASS. Browser suite expanded to test all six requested services in owner and tenant scopes, close/reopen/reload, persisted source alias and denial of another tenant's alias.
First browser run: 22/27 passed; five stopped at the existing 20 logins/10min per-IP guard. Test-only session reuse fixed unnecessary repeated logins, with production authentication unchanged. Final multi-engine browser receipt is tracked in SOCIAL_ACCEPTANCE_20261012.json.
Anonymous host link probe: TikTok, Snapchat, WhatsApp, Instagram, Telegram HTTP200; Salla HTTP403. This proves only link response, not official authorization or user's phone acceptance.
## Remaining implementation and external gates
TikTok/Instagram/Snapchat automatic account authorization and publication adapters remain unfinished. Snapchat Login Kit alone is not publication or direct-message access. Salla and WhatsApp expose existing encrypted identity probes, not tested order synchronization or message delivery. Official app registrations, scopes, authorized per-tenant credentials and controlled account-specific results are required.
No real tenant metadata, secret, social message, publication, camera or legal-admission record was changed in these tests.
## Sources reviewed
https://developers.tiktok.com/docs/en/login-kit-web
https://developers.snap.com/snap-kit/login-kit/overview
https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started.md/
https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login.md/
