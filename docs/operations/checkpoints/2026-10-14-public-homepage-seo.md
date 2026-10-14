# 2026-10-14 — HRB public homepage SEO/GEO candidate

Task: HRB-PUBLIC-HOMEPAGE-SEO-20261014
Target: https://hrb.it.com/ only; canonical branch hrb-phase3-orchestration.

## Original deficiency
Salla observed SEO 56/100 and GEO 28/100. The existing React landing has useful content but client/index.html contained only an empty root. Express production static SPA fallback served no initial headings or visible service text.

## Bounded implementation
Shared factual Arabic source shared/publicHomepageSeo.ts supplies React and Express.
Express production GET / and Vite dev / inject crawlable homepage H1/H2, actual service descriptions, five FAQs, title/description/canonical, OpenGraph 1200x630 social PNG, Twitter card and Organization/SoftwareApplication/FAQPage JSON-LD.
Four services use existing guarded URLs through registration; no fabricated products, pricing, ratings or unverified integrations.
Auth callbacks, protected deep routes, business APIs and tenant isolation stay unchanged. PWA cache correction only caches clean anonymous home; six contract tests added.

## Release prerequisites
Candidate app commit: 029463f214fff3a0559764ff8e874b51d1efb0e3. Pre-image code commit cbe044eb91b3071cc4e69ca37927e4fad4b541ab already PASS Canonical, Playwright, Security/Tenant, Security, Brand, Execution Pulse.
All CI on this final checkpoint commit requires fresh exact-SHA PASS before production.
Last live production f9c4804b26b51de636298621d96c6c96de7a24c0. HRB705 checkout /opt/hrb-engine contains 27 uncommitted files on an ops branch: do not reset it. Existing scripts/deploy-from-ssh.sh creates a detached release worktree; scripts/deploy-canonical-safe.sh checks backup/build/tests/DB health and app-only rollback. n8n currently unavailable; GitHub SSH lacks host secret; Remote Desktop Commander server1.hrb.it.com connectivity verified.

## Acceptance
Require exact-SHA CI, safe-script verified release receipt, public / response text and valid JSON-LD, accessible social image, /api/version SHA exact match, /api/health healthy, login/API isolation and zero real data writes.
No site-live acceptance or production deployment is claimed by this checkpoint.
