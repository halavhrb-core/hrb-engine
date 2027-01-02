# 2027-01-02 — Madar direct Elias actions

MADAR-ELIAS-LINKS-20270102 · Owner approved publishing both updates after tests. The existing signed chat and owner's Gemini server key are independent. The signed chat checks exact text and a workflow receipt, while direct Gemini checks an independent generation response. Both checks use short synthetic text after an explicit click. No customer text, uploaded file or credentials enter these checks. Model output cannot open accounts or initiate actions. Existing provider consent, role, admission and publishing gates remain in force.

Release recipe for the [Elias manifest](checkpoints/2027-01-02-madar-elias-links.json). Recreate the previous verified UI overlay first. Apply only the new commit's `git diff -U2 HEAD^ HEAD -- client/src server ':!client/src/pages/TenantAdvisorPage.tsx'` followed by the manifest's tenantPatch for the older customer chat layout. Verify all 14 resulting SHA-256 values. Do not include pending sign-in, media or schema changes. Confirm live delivery separately from the Cloud Run traffic and public release/readiness endpoints.

# 2027-01-02 — Madar daily tasks and unified navigation

MADAR-ESSENTIALS-20270102 · Release candidate for the approved UI-only change in Doha.
The public entry continues through sign-in to `/tasks?view=essentials`. The original inbox remains at `/tasks`. The existing owner route serves `/admin/platform?view=essentials` under its own access checks. Business-only shared styles, search, grouped service rows and live task summaries use existing permissions and providers.

Reproducible release inputs are recorded in [the UI manifest](checkpoints/2027-01-02-madar-essentials.json). Apply just this commit's client diff to the approved running source b5e31e0b2d57 with the previous business build allowlist. Compare all twelve resulting file digests. No pending authentication changes, database migrations, service bindings, other scopes or illustrative prototype data enter this release. Confirm serving status separately via the rollout receipt and `/api/version`.

# 2027-01-01 — Madar individual access and Elias

MADAR-CUSTOMER-VERIFICATION-20270101 · Development review only. [Arabic verification record](checkpoints/2027-01-01-madar-customer-verification.md). Live intake showed b5e31e0b2d57 and no registered tenant in the owner view. Sign-in was configured for Google and Microsoft. Mail and SMS were unavailable. Gmail and Drive had no usable connection and Google declined the Gemini model metadata request. No real customer, secrets, billing, release, or production database changes.

Local checks passed for a personal trial with no commercial registration, fresh OTP sign-in, owner isolation and an internal Elias conversation. The + menu supports local editing, saving and device sharing. Approved private uploads were exercised with mocked storage. WhatsApp OTP is opt-in for bound regular members, with migration 0078 applied only on isolated PostgreSQL. The optional Doha delivery manifest accepts version numbers for an exact candidate and checks selected authentication methods before promotion. Payment, tax and registry providers remain disconnected. Standalone development checks used synthetic data only.

631 Vitest checks and 304 Node checks passed on the selected suites, plus typecheck, local client build, server bundle and mobile browser simulations. Review the accumulated branch delta and await release-specific owner approval before any live change.

# 2026-12-17 — subscriptions vault candidate

Owner route `/subscriptions-vault` reads subscription items, sync receipts, and spend approvals from PostgreSQL. Snapshot reads are cached and capped at 150ms. Live refresh is read-only and aborts at 4500ms. Spend execution requires a quoted row, a single-use 5-minute JWS, and an amount inside the stored ceiling. No payment connector is called. Migration `drizzle/0077_subscriptions_vault.sql` is additive and was not applied to production.

# 2026-12-31 — local customer recognition, government lookup off

`/customers/recognize` accepts a national id, a unified registration number, or a 10-digit commercial registration, stores only a tenant-scoped hash, and can keep a manual establishment summary plus disclosure activities and manual activities or notes that were not in the disclosure. The page states that government lookup and Wathq registration are off. Local alerts cover the missing summary and a manual activity absent from the disclosure. Migration `0076_customer_recognition.sql` is source only and is not applied on a live database by this change. No Wathq request, no secret, no payment, and no production deploy.

# 2026-12-31 — Madar owner chat team summaries

MADAR-ELIAS-HANDOFF-20261231 · Review only. The previous components build matched the live service at b5e31e0b2d57 (receipt 35475). The owner chat can display an Arabic team summary from an existing reply with separate contributions, evidence and follow-up. The report is informational. No approval, closure, authorization or account state is derived from generated text. The receipt identifies a message. Malformed or ambiguous text falls back to the original answer. Specialist replies and signed chat checks retain their existing layout. No new client fetches, customer data, persistent chat memory or changes to Office.

The n8n team tracks a restricted per-role status separately. Each role reports only its latest signal, not a verified history of completed tasks. A coordinator may miss an update. Always check the output and independent evidence. The current build stays assigned to Codex, with an independent reviewer. A different owner approval is needed before the site change goes live.

48 focused Node tests passed. Transformed TS/TSX and parsed three example replies from the integration. No full build, signed owner browser test or deployment for this change. Revert the presentation changes together if the owner flow regresses.

# 2026-12-31 — Madar owner components and direct actions

Continues MADAR-ELIAS-GOOGLE-OFFLINE-20261231. Previous approved build 9827d5d8-43ea-441e-8f0a-f80adb184ccb delivered 2d4c25f7 to Doha. Verified the baseline at 100% on hrb-engine-elias-2d4c25f7-9827d5, service generation 83. The owner approves publishing this simpler interface after successful checks.

The chat header, attachment menu and /admin/agent-console?connect=components open one sheet. Authorization starts only on a selected action. Existing accounts expose granted services, preview and explicit draft insertion. Unconfigured services have no connect control. Setup and diagnostics are isolated under owner operations. The in-app map can add a manually chosen point to the draft. No device location, new permissions, messaging, changes to tenant flows or other deployments. Google offline and Snap enrollment still require their own configuration. The Gemini denial remains separate.

Pre-release verification passed locally with 107 business checks, 54 isolated PostgreSQL tests and targeted TypeScript checks. A browser exercise with synthetic data at 320, 390, 430 and 920 pixels covered returning accounts, single and combined grants, the attachment menu, preview, preserving drafts on cancellation, map selection and rejection, temporary chat failure and owner denial. Awaiting verified Doha release at this checkpoint.

# 2026-12-31 — Approved Madar rollout, Gemini refusal coverage

The owner approved the combined release. Doha build e6ef2478-c6d7-4764-8a7b-709a344d0b89 of ec4b08c0 passed the Node suites, then stopped on a single stale assertion in madarMail.test.ts. It expected a generic authentication failure on 403 despite the gateway and its dedicated tests distinguishing 401 from 403. The new cases assert both exact outcomes, denial, receipt, corresponding failure audit and redaction. No production logic changed for this correction. All 31 local focused checks passed with synthetic provider responses. The live revision remained b289759b. The independent GitHub Actions quality job reported an account billing lock before startup. No billing settings were changed.

# 2026-12-31 — Direct owner actions in Madar

Continues MADAR-ELIAS-GOOGLE-OFFLINE-20261231 from 1af7df9c. Live verification at intake identified b289759b in Doha with 100% traffic. The owner sheet confirmed the Microsoft grant for both services. Google offline linking remained unavailable. Gmail and Drive APIs were enabled but the Google OAuth secret had no version. Maps browser and server configuration passed readiness only. No Snap credentials were bound to the running revision.

The owner sheet accepts direct targets drive, gmail, snapchat and google_maps. It checks status without opening a provider, reading content or loading maps on entry. A connected service takes precedence over a new consent prompt. The existing directory paths for Snap and Maps now lead to these actions in the owner view. Enterprise workflows are independent.

Snap Login Kit uses the app-specific subject and display name only. The server requires HRB_OWNER_SNAP_CLIENT_ID and HRB_OWNER_SNAP_CLIENT_SECRET and the registered https://hrb.it.com/api/auth/owner/snapchat/callback. Grants remain isolated by owner, provider and client. The profile is verified on return before saving and on status checks. Disconnect removes the local authorization. No permission to send, manage ads or read messages. Maps requires a deliberate tap and provides an inline map from the existing Madar build. It does not request device location or personal saved places.

Evidence for this candidate includes 104 focused Node checks, 42 existing Vitest checks plus three temporary integration cases with isolated PostgreSQL 17.12 and synthetic provider responses, focused TypeScript checks and local Chromium flows at widths 320, 390, 430 and 920 with simulated provider traffic. These checks are separate from the complete regional build and production consent. No production revision, IAM, secret, billing or other platform changes at this checkpoint.

# 2026-12-31 — Madar mobile connector choices and provider diagnostics

Continues MADAR-ELIAS-GOOGLE-OFFLINE-20261231 at 9555987b. At intake the live Doha service reported b289759b, build 35ca764a-1787-4770-b19c-56b7f9926972, revision hrb-engine-elias-hub-b289759b-35ca76 at 100%, with outbound mail held. No enabled version of the owner Google OAuth web credential was present. A rejected Gemini metadata check is separate from consent.

The connectors shortcut opens the same sheet as permissions. On the reported iPhone layout zero selected services had left Continue disabled without guidance. Direct buttons now specify both or one read-only service, with separate renewal and expansion choices. Owner-only setup guidance collects no credentials. Gemini diagnostics return fixed local codes only. No new scopes, migrations, agent activation or billing changes.

Local evidence includes 115 Node checks, 42 focused Vitest checks against an isolated database and test doubles, and four browser widths. Simulated consent and restart with PostgreSQL are not proof of live provider authorization. Release approval, full regional build and preview, Google credential binding and personal consent are distinct gates. GitHub workflow startup remains separately tracked.

# 2026-12-31 — Madar owner consent continuity and isolation

Continues MADAR-ELIAS-GOOGLE-OFFLINE-20261231 on b289759b. The owner sheet keeps a single Google card, with Gmail and Drive selected together initially and individually optional. Only server-managed consent is offered. Hiding the page cancels pending views, returning rechecks the account without opening consent, and adding a preview to a draft checks the active grant again. Stale refresh failures cannot label a newer token as expired. Legacy paired storage now conditions rotation and invalidation on the encrypted snapshot.

Targeted local verification on the changed subset with synthetic provider responses and cached dependencies: 81 Node checks including workflow validation and diagnostics, 31 Vitest checks including disposable PostgreSQL, 11 separate jsdom UI checks, and a focused component type check. These do not attest to a full build or to GitHub success. Upload and CI only. No deployment, live consent or production configuration changes authorized in this review.

# 2026-12-31 — Madar owner accounts release candidate

Integrated the unpublished work at 0a9205f5 on top of the verified 290d57b1 production baseline. One owner accounts panel handles Google and Microsoft. The owner chooses mail, files or both. External consent stays user-driven. Read-only lists and text insertion remain manual. New encrypted records use the existing PostgreSQL integration registry with owner/client isolation, stable consent IDs, one-time PKCE and atomic refresh. No production schema migration is required for this path. Delegation drafts remain inactive.

Local verification included 110 passing Node tests and a simulated browser round trip with encrypted test storage, separate owners in unit tests, reload in a fresh session and disconnect. The paired compatibility path and the staged PostgreSQL 0075 were also exercised in isolated tests. No production credentials, live provider grants, GitHub workflow success or rollout are inferred from these checks. Approved scope is Madar only, me-central1, after verification. See MADAR-ELIAS-RELEASE.md and MADAR-ELIAS-GOOGLE-OFFLINE-20261231 for remaining gates.

# 2026-12-31 — Madar owner integration and delegation gates

The live Doha revision verified at intake served 290d57b1. The previous session-only consent remains available when the new paired path is explicitly unconfigured. See [the Madar release record](MADAR-ELIAS-RELEASE.md) for all three active ledger items, the six prior run IDs and exact verification gates.

Local evidence covers 22 owner and OAuth tests using isolated PostgreSQL and simulated provider responses, 44 Node results for client, delegation, rollback, Doha release and PostgreSQL contracts, 11 migration coverage tests and four read-only diagnostics tests. Migration 0075 was applied twice to an isolated local database and the three new schema checks passed. No live Google grant, n8n execution, production deployment, expenditure, GitHub green run or Codex environment publication is asserted by this commit.

# 2026-12-31 — Elias Google consent and Gemini metadata

HRB-ELIAS-GOOGLE-20261231 is a Madar release candidate based on b72b818e. The permissions sheet and owner integration catalog point to /admin/agent-console?connect=google. Each Google service requests its own read-only scope from a user gesture and verifies a profile before displaying the account. Browser grants remain in memory within the signed-in owner screen. Reading the recent list and inserting reviewed text require separate choices. No send, client secret, IAM or Office changes.

Gmail and Drive APIs were enabled in the existing Google project. User consent and any Google Workspace approval remain external gates. The configured Gemini credential returned HTTP 403 ACCESS_DENIED for model metadata and listing. A separate user-initiated test reports the result without submitting prompts. No change to billing or execution authority.

# 2026-12-31 — Elias connection receipts and touch safety

Prior Madar version 4d0df813b408 served 100% in Doha. Production check 35341 and maintenance action 35344 returned successfully. An independent read matched maintenance receipt 35347 in item 1. The deployment authorization check 35348 had no cloud account configured in its workflow. No broader authority follows from operator-led deployment.

The signed owner workflow adds a read-only connections action. It checks identity provider configuration, the most recent internal check number and the existing cloud authorization probe. It cannot launch a build or access chat drafts. The mobile confirmation initially rejects taps and returns focus on dismissal. HRB-ELIAS-LINKS-20261231 records coverage. No payment, OTP activation, IAM, DNS or database migration is part of this release.

The separate Office guide workflow now skips HTTP for 46 services without an assigned destination. 35349 verified the skipped branch. 35350 simulated the destination response. No new government submission or Office application rollout.

# 2026-12-30 — Elias mobile tools and scoped operations

The owner requested publication on Madar. Verified starting revision 382034e4abe8. The n8n workflow AsV0vK3DGsrRq2HO is published with a separate request purpose, a fixed operation allowlist and no model call. The platform owner can check release parity, entry pages, guest denial and the Diwan frontend. Only an explicit maintenance confirmation requests the existing internal maintenance upsert. Neither request accepts a draft, attachment, customer identifier, custom URL or shell command. The general-purpose executor stays off. The tenant workspace remains separate.

Local coverage and workflow version are in HRB-ELIAS-MOBILE-OPS-20261230. Verify image, scope, health, signed receipts and real owner UI separately. GitHub checks on the parent were blocked before step execution. Do not merge or change account billing. No Office deployment.

# 2026-12-30 — Authenticated owner verification and source receipts

Madar revision hrb-engine-elias-c6316a7d-v1 reached 100% after isolated and live release checks, including PostgreSQL, scope separation and guest rejection. The actual owner session received chat receipt 35337 and check 35338. The approved read-only comparison received reply 35339 for c6316a7d6a49. A local source question about permissions returned Arabic coordinator guidance. All 15 visible missions returned individual source-only receipts. None of these grants unrestricted writes or certifies separate specialist models.

The follow-up preserves the concurrent composer changes from 4ce9629a7243 and removes minute polling of a control-zone endpoint in the business application. The control-only endpoint keeps its original denial policy. A single explicit owner action can now request the 15 fixed source checks. Receipts stay in the page. Office remains a separate service on its verified guide release. GitHub jobs on c6316a7d6a49 failed before executing steps. Keep the draft open.

# 2026-12-30 — Madar owner chat and mobile evidence

The owner requested publication. This candidate is based on 92b84cfa18fa36851f824066931de552fe4f2029. The owner-only signed channel has a dedicated key and explicit consent. It does not activate general external AI. A signed synthetic request to the published workflow returned receipt 35334 with independent diagnostic 35335. The owner browser session and any external write capability remain unverified. Office deployment is separate.

Testing covered 30 Node and 36 Vitest checks. Mobile layouts were checked with synthetic data. The source-only console separates evidence, conversation and execution and retains gate checks. See the five HRB-ELIAS entries in TASK_LEDGER.json. Verify the new release independently before promotion.

# 2026-12-30 — Business and Office releases

Base 1489aecdf6ca0df0e47d4268070110197907cbfe. Five independent changes listed in TASK_LEDGER.json for 30 December. The owner requested publication of both applications. Review the live SHA and runtime health independently for each. Do not infer signed-in access, delivery or third-party transactions from public probes.

- Business. Strict single-message parsing, matching health and version claims, no idle advisor polling, and no local-command history in advice. The mail delivery hold remains in effect. Testing covered 91 checks locally.
- Office. The 132-service guide includes preparation, destination-specific searches and local progress files. The public build contains four static assets. The separate inbox adapter is not connected to production. It requires Office sessions and PostgreSQL policies. 142 UI and data checks, browser checks at two widths and two synthetic database checks passed.
- Operations. Retain request-based scaling in Doha. Prior live releases e1653547 for Business and b39a3c5f for Office. Inspect the active revisions after rollout. No DNS or tenant-data changes in this release.

# 2026-12-28 — Owner monitoring and role-aware navigation

HRB-MADAR-OWNER-MONITOR-20261228 (madar-owner-monitor-2124cea)
on hrb-phase3-orchestration, based on 2124cea. Release candidate only.

- Live entry checks run separately from historical task progress. The ledger timestamp and overlapping counts are explicit. The monitor and task details share one calculation.
- The owner can open the particular task selected in the command center. Tenant-only destinations keep their permission checks and offer relevant owner actions without changing sessions.
- Verify the deployed release, actual sign-in and authorized customer workflow separately. No changes to production, customer records or DNS.

# 2026-12-28 — Madar first business customer

HRB-MADAR-FIRST-CUSTOMER-20261228 (madar-first-customer-0ea3de71) on
hrb-phase3-orchestration, based on 0ea3de71. Release candidate only.
The public service still reported bcf7f52 at pre-push verification.

- New verified businesses land on /activation. Individuals keep /subscriber.
  One entitlement decision covers the subscription API, activation and
  operational data admission. Legacy trial starts require current consent
  and cannot refresh a trial or replace an existing plan. Concurrent start
  and cancellation attempts produce one transition.
- Subscriber setup waits for per-tenant review before querying sources.
  /admin/readiness-overview checks public dependencies independently of
  the task ledger. /admin/tenants retains separate identity and admission
  decisions with evidence. No permissions were expanded.
- /onboarding/data resumes a tenant's initial plan by mode and sector.
  General inventory uses the guarded editor directly. Grocery and spare
  parts serialize simultaneous starts and row staging, reject conflicting
  retries and preserve the checkpoint. Migration navigation opens connector
  setup. No data source or file transfer is activated automatically.
- The canonical deploy list now includes existing 0074 after 0073. Ten
  additional assertions cover OTP time and phone sign-in schema. No new
  migration. Check existing schema, OTP clock semantics and backup before
  any rollout. No production database was changed.
- Local results: TypeScript, Business build, 149 Node tests, 1734 Vitest
  cases in 246 files after fixes, plus the separate 25,000-record volume
  test with reconciliation and rollback from the initial run. Five initial
  failures were resolved by including the missing migration, mounting the
  owner fixture in platform scope, exercising the shared credentials schema
  and keeping the local database runner's PGDATA out of showcase tests.
  PostgreSQL 16 offline restore matched 214 tables and sample checks.
  All 90 read-only schema checks passed on the disposable restored database.
- Chromium tested activation, identity submission and persistence on mobile
  and desktop, separate owner approvals, plan resume and first item after
  reload. Synthetic accounts, local SMTP and local database only.
- Public checks confirmed service and database response, Google challenges
  and Microsoft redirect. External identity completion for a new subscriber,
  email and SMS delivery, production backup, integrations and deployment
  remain unverified. Require release checks, matching SHA, a fresh subscriber
  session and tenant-specific evidence before admitting live customer data.

# 2026-12-27 — Madar financial review candidate

HRB-MADAR-FINANCIAL-REVIEW-20261227 builds on b1b1cf0. The previously
observed public release was bcf7f52. Business only, no migration. No claim
of deployment or financial-provider activation.

- /accounting/banks reads one SAR account locally (CSV, TSV, single-sheet
  XLSX, strict six-column text PDF). No OCR. Only date bounds are used for
  the optional admitted receipt query. It refuses truncated comparisons.
  Flags are review hints. Session notes and drafts are local only.
- POS closing review takes manual values and optional evidence references.
  No cameras, bank transfers or writes to customer financial records.
- Period opening balances, partial receipt and excess review, scoped exports
  and printing, document search, customer invoice page exports, and
  confirmed suspension or resumption of existing access links.
- Local verification: 36 focused Node tests, 17 existing navigation tests,
  PGlite with Drizzle and synthetic tenant fixtures (18 statement executions),
  mobile and desktop Chromium, plus a Vite build of the new React page using
  a test RPC client. Verification does not cover the full app release,
  a signed-in production tenant or live integrations.
- Before promotion verify full repository CI, region eligibility, app scope,
  authenticated tenant isolation, PostgreSQL and release SHA. Keep the former
  revision until promotion and rollback checks pass.

# 2026-12-24 — Madar platform owner gateways

Business release c3c62d094e089ebf44f5057d1ab1689bc760aba0 was serving
100% in Doha at the time of the change. Cloud Build bef96f76-bd00-427b-8bab-430caa230a07
passed. n8n run 35100 verified the public SHA and PostgreSQL. Verified the
30-day individual plan without an organization, Microsoft common redirect,
Google challenge, Riyadh map and 28 catalog entries. No customer session
was created. The registry contained no enabled connections. Email OTP,
phone OTP and WhatsApp delivery were not configured.

In platform scope, the tenant provider form was calling a tenant-only
resolver. The owner dashboard now reads the server credential through an
owner-only, fixed Gemini model metadata check. The existing chat status
is shown separately. The organization editor retains its original guard.
Do not change tenant admission or enable billable processing to run this check.

Release candidate for hrb-engine in me-central1. Verify the live commit,
anonymous rejection, owner connection check and audit after promotion.
Office remained on b39a3c5 with its independent public directory.

# 2026-12-24 — Madar individual accounts

Business only. The direct URL is /login?mode=signup&accountType=individual.
A professional label is descriptive. The signup receipt carries the validated
label and consent for the 30-day trial. A verified identity gets its own private
workspace. No membership of an existing organization, legal data admission,
platform role or automatic charge is granted. Existing business signup and
login remain separate. No schema changes.

Microsoft accepted the configured app credentials. The owner setting now
allows personal and work accounts. Verify a full consumer sign-in separately.
Google Identity is configured, external Gmail completion is unverified.
Email stays gated pending an active SMTP or Resend sender. The owner can
inspect WhatsApp readiness without reading any secrets. WhatsApp login and
sending remain disabled. The Business Vitest suite passed 181 tests.
Session revalidation loads the user openId before checking active membership.
All 20 packaging and scope checks passed.
Promote only the verified Business build in me-central1. Check the release
SHA and public signup on hrb.it.com. Keep Office independent.

# 2026-12-24 — Office guest directory search

This Office-only change synchronizes the already deployed 132-service catalog
and draft book from b39a3c5fa75ab5ff1cbc46e6dd3351a1be26c008 before adding
a first-name display fragment. The fragment grants no identity or privileges.
Guest searches use only the public catalog. No name is built into the page,
no search or view metrics are stored, and no account is created.
The ordinary page and the #work bookmark retain their original behavior.

Release candidate for hrb-office in me-central1 only. The isolated packaging
and verification inputs remain pinned to deploy/platforms at the Office SHA
above. Local checks passed all 23 tests in that suite with the updated Office
directory. WebKit checks exercised narrow and wide guest entry, search,
ordinary mode, and return to guest. Verify the served SHA and asset digests
separately after promotion. No change to the Business service.

# 2026-12-23 — Madar email and registration checks

Production was aligned with 5036fd861 at the start of this work. The candidate
keeps the Business build separate. An absent mail sender disables requests before
account lookup. API delivery uses RESEND_API_KEY and a plain RESEND_FROM address.
A complete SMTP configuration takes precedence. A resend.dev address is for a
Google-authenticated owner test only. No secret or live email delivery is assumed.
Test from the owner's health view and match the receipt in the inbox before
reporting delivery. Subscriber verification still requires a separate test.

Local tests passed for delivery rejection, concurrency, reuse prevention, trial
consent and access restrictions. The local commercial registration check only
matches the active tenant. It makes no Wathq request. No ZATCA enrollment,
billing or customer data changes are included.

# 2026-12-23 — Madar authenticated trial link

The 71016f819 release passed public checks in 1619 ms with matching SHA and 100% traffic.
The owner session remained isolated. Riyadh rendered ten map tiles and Microsoft
accepted the application credential. Interactive customer Microsoft login remains
unverified. Public requests with missing or invalid consent were rejected four
times. An owner opening the signup link saw a missing page. This follow-up
shows the same trial terms in read-only mode for authenticated visitors.

# 2026-12-23 — Madar trial consent and owner diagnostics

Candidate on 9b1ae0c16ee5c20ec0435b72063e288f04a0175e for hrb-engine in me-central1 only.
New subscriptions must accept the current 30-day trial terms. The server records
the text, version and timestamp in the same transaction as the verified account
and membership. Login and platform roles are unchanged. Real data admission
remains separate. No paid subscription, provider onboarding or new secrets.

The local PostgreSQL suites passed 31 cases including separate customer receipts.
The owner can load a public Riyadh map on demand from platform health. Microsoft
configuration and successful interactive sign-in are distinct. Confirm the
candidate, public release identity and browser behavior before reporting live.

# 2026-12-23 — Madar owner and subscriber navigation

The first account isolation build passed service checks, then the owner
navigation query failed on a browser refresh. Traffic returned to the previous
revision. This follow-up checks the two authenticated navigation queries
independently from tenant data. The owner must have platform scope. Customer
records still require a valid membership, a tenant, and existing policy gates.

The mounted router tests cover platform navigation, rejected customer reads,
non-owner administrators, wrong scope and suspended accounts. The isolated
PostgreSQL test also opens both distinct customer shells and the owner shell.

# 2026-12-23 — Madar account separation (Doha)

Business only. The server rechecks active users, unique active membership and
active tenants at request time. Platform accounts stay outside tenant scope.
Microsoft sign-in requires a provisioned organization identity. Email matches
never link an unrelated identity to an existing account. The dedicated callback
and the public provider registry share the Microsoft configuration check.

Isolated tests passed for two subscriber organizations, platform access,
account suspension, membership revocation, email codes and Microsoft identity.
Live subscriber sign-in, Microsoft user consent and outbound SMTP delivery
still require independent evidence. No changes to subscriber records.

# 2026-12-23 — Google sign-in for Madar (Doha)

Scope is hrb-engine on hrb.it.com only. HRB_GOOGLE_IDENTITY_ENABLED=true
selects Google's web identity button with the existing OAuth client ID.
The server verifies Google's signature, audience, issuer, email and a short-lived
browser-bound nonce. Successful verification consumes the challenge once in
PostgreSQL. The existing code/PKCE flow still requires the configured secret.
No new passwords, domains, grants to user accounts or client secrets.

Login uses the existing account binding rules. Only an explicit signup with
a business name may provision a subscriber through the existing boundary.
Before promotion check the restricted build, SHA alignment and service health.
Verify Google account selection on the public page. Only a returned, verified
identity with an authenticated session proves a real user's sign-in.

# 2026-12-23 — Madar commercial UI release (Doha)

Current work is confined to HRB Business (hrb.it.com, hrb-engine).
HRB Office is an independent product and is not part of this release.
This supersedes the previous instruction to include farms in Business.
Do not promote the mixed review branch as the Business release.

The Business entry is pinned to VITE_HRB_APP_SCOPE=business. Business
retains commercial accounting, inventory, POS, logistics, employee tools,
manufacturing, cameras and integrations under the existing permissions.
Reject retired product URLs before SPA login. Hide noncommercial
capabilities without removing grants or copying them to new roles.
The authentication and subscription backends are unchanged.

Local release checks cover UI isolation, client permissions, stale URLs
and automatic rollback. A build is not a production receipt. Before
reporting a rollout, compare the live /api/version with the GitHub branch,
check /ready, /api/health and the public entry, then re-run the browser
journeys. Initial OAuth redirects do not establish a signed-in session.

# 2026-12-22 — HRB Business Smart House platform structure

Exactly five independent entry directories under apps. Each owns index.html,
package.json, identity and its build. No public directory of destinations or
links between products. Business alone uses HRB705 in Doha and the existing
tenant API. The private dashboard, farms, commercial cameras and financial
command center remain internal, subject to the existing grants. No separate
farm product is published. Do not include other app sources in a Business build.
Interface speech is opt-in. The separate local tools have no live external
integration or deployment implied by this changeset. Verify the resulting
revision, browser journeys, database and canonical SHA before claiming release.

# 2026-12-22 — Browser maps and verified login methods

This changeset targets the existing Doha service and hrb.it.com.
Use the domain-restricted Maps JavaScript credential at frontend build time.
A basic map can display confirmed positions without an advanced marker map ID.
Server-side geocoding remains gated separately.

Google first-link requires an authoritative verified address, a single active,
unbound user and a callback matching the original provider and origin. Email
OTP readiness requires a relay with credentials and a sender. Phone login
requires 0074, an approved sender, Taqnyat credentials and an explicit switch.
Only recently authenticated regular accounts may bind a verified number.
No contact records are imported. Provider tests use mocks. Check actual delivery
and a fresh sign-in before declaring a method operational.

The prior production revision hrb-engine-ms-dc51bd is the rollback target.
A build or a successful provider redirect alone does not confirm a deployment.
Verify /ready, /api/health, the build and commit, and the public page.

# 2026-12-21 — grocery checkout review candidate

Based on `82d0845f3756dff3e025afc72595809631717304`. This review includes
the barcode queue from #80 with a stock limit message. It takes only T07 and
T08 from #97 (tenant command validation and the accounting decision helper).
The December 15 entry below and its ledger item are preserved as historical
evidence for [the source branch](https://github.com/halavhrb-core/hrb-engine/blob/d87b86bd2569ec9756d92c862345f7682867610b/TASKS.md).
No other workstreams or merges from #97, #48 or #76 are included.

See the [Dammam build and test procedure](dammam-cloud-run.md) and the
pull request for local test results. PostgreSQL migration 0073 converts
OTP timestamps and expires outstanding legacy codes once. Schedule it in the
original database time zone before switching versions. Keep customer admission
closed until a separate operational review. The printed sale receipt is
operational only. The local rehearsal does not establish live mail delivery,
cloud connectivity, fiscal clearance or a deployed SHA.

# 2026-12-18 — HRB31 agent boundaries and sector monitoring

The [checkpoint](checkpoints/2026-12-18-hrb31-zones.md) records 22 sovereign, 6 control and 3 showcase assignments, 35 packaged sources and 90 local checks. Only the n8n HTTPS monitor was activated. Hosting authorization and Dammam rollout remain open.

# 2026-12-18 — HRB705 source packaging

Node packaging verifies 33 governed sources outside dist/public and 29 registered agents. Source tests pass on a staged runtime. Docker execution, the database restore and Cloud Run rollout remain unverified. See [build instructions](HRB705_CONTAINER.md).

# 2026-12-15 — ten code tasks, tests only

Ten gaps already in the source are closed on `cursor/ten-code-tasks-e09c`: asset writes use the CSV normalizer, an unchanged asset update does not write, CSV headers accept أل التعريف and a quoted comma, Arabic-Indic digits fold into the asset number, office search folds `ة/ه` and `ى/ي`, `image/jpg` is accepted for a `.jpg` file, command text rejects a synthetic Bearer header and a private-key block, a posted ledger decision is not strong when the author approves their own entry, merchant topic routing recognizes الأصول, and captioning is an internal slot that cannot claim a silent external provider. Acceptance is the focused Vitest output in `TASKS.md` plus 120 passed tests across the seven touched files at 05:29 Asia/Riyadh. No production deploy, no secret, and no payment path was changed.

# 2026-12-14 — operational assets register

Migration `0072_operational_assets.sql` adds tenant-scoped `assets` (number, type, plate, status, location) and append-only `asset_movements`. The checked-in CSV is 147 synthetic rows, not customer plates. Import accepts those rows once and rejects a repeated number or plate. List is open to the locations permission; create, update and import require an admin. There is no delete procedure, and the movement trigger rejects UPDATE and DELETE. No production migration was applied. Evidence is the migration, `fixtures/operational-assets-147.csv`, and the operational asset tests.

# 2026-12-13 — service probe, no new subscriptions

Cursor session probes on 2026-12-13 at 10:09 Asia/Riyadh: Notion, GitHub user HRB705, Figma starter/View, Canva, Linear, four identical Asana connectors, and two Google Drive accounts answered. AthenaHQ returned unauthorized and BulkPublish needs auth. Public `hrb.it.com` completed TCP/443 and then timed out during TLS twice; that does not prove the host is down from inside HRB705. Confirmed receipts remain Cursor 129.99 SAR and Notion 99.99 SAR from 2026-10-18, with announced renewal 2026-11-18 and no newer receipt. No in-product integration and no new purchase is claimed. Evidence: [SERVICE_PROBE_20261213.json](evidence/SERVICE_PROBE_20261213.json). Notion register: https://app.notion.com/p/6446f4b37a9942e4a6b44cb254cefafa

# 2026-12-13 — Barq operation guard and task controls

[T-001](../../QUEUE.md) saved an unpublished internal n8n workflow (`zhAq0aTLIA2pM5FI`). Manual execution 34778 verified receipt mapping only. PostgreSQL 16.2 in isolation accepted all 251 distinct operations and one of 12 simultaneous copies. [T-002](../../STATE.md) is blocked by a refused n8n PostgreSQL connection and an unspecified upstream workflow. No live schema install, production deployment, or real data. Live server SHA unverified. See [operation guard](../../integrations/n8n/docs/OPERATION_GUARD.md).

# Latest checkpoint: 2026-12-07 private work agent candidate

Two existing private role identities reused in local work panels, ledger review and office task queue; 25 reference candidates, 13 fixed public research topics. 29/29 focused JS assertions PASS for core 5bbe0d58726b01a975b39b43d6ef35392b402540. Full UI/build/Vitest/DB and live connectors pending. No production, official submission, financial posting or new subscription. See checkpoints/2026-12-07-private-work-agents.md.

# Latest checkpoint: 2026-12-06 office P0 local readiness candidate

40 services, nine additional readiness templates, existing resident founder checklist preserved, local exact-halalas fee and date alerts. 47/47 focused helper assertions PASS in JS runtime, full CI/build/Vitest/browser/tenant/storage pending. No external connection, persistent data, payment, or production change. Next P0: durable authorized cases and deadline/receipt records. See checkpoints/2026-12-06-office-p0-readiness.md.

# Resident founder investment preparation — 2026-12-06

Existing CRM investment entry now offers a dependency-aware internal checklist. All 64 review combinations passed in Node; browser, full CI, persistence, and authorized provider integration pending. No production release.

# Latest checkpoint: 2026-12-06 government services office preparation candidate

Reuses existing office_services CRM surface. 27 categorized public service entries, Arabic search, eligibility/parallel plan, draft and local attachment checks, manual unverified receipt review. 42/42 exact helper cases pass in JS runtime; ordinary renewal, visitors and duplicate civil cases are separately gated. full CI/typecheck/build/Vitest/browser and authorization checks pending. No provider connection, persistent case storage, production deployment or real-data operation. See checkpoints/2026-12-06-government-services-office.md.

# Latest checkpoint: 2026-12-06 contract service source candidate

Issue #92 continued using existing supportBridge and accountingBaseline. Added explicit-calendar SLA/heartbeat preview and exact-halalas tenant opening-balance preview. 24 deterministic helper tests pass in JS runtime; full typecheck/build/Vitest/DB/browser and production acceptance pending. Desktop offline, n8n internal error and base CI startup_failure. No production change, actual device connection or real-data operations. See checkpoints/2026-12-06-contract-services.md.

# Latest checkpoint: 2026-10-19 merchant advisor policy candidate

Merchant topic recognition and integration-first advisory guidance updated; 29 native policy/source-contract checks PASS, four TypeScript files parse. Full typecheck/build, 28 Vitest policy cases and six new router cases remain unexecuted. Existing hourly evolution task updated in place. No production deployment, new execution commands, device connection or permanent label service claimed. See checkpoints/2026-10-19-merchant-advisor-policy.md.

# Latest checkpoint: 2026-10-17 platform audit and OTP repair candidate

Actual host access recovered. Live production is bd02a9cde with canonicalAligned=false. Real PostgreSQL regressions exposed missing OTP consumption timestamps and concurrent attempt/consumption races; the candidate repairs these and identity-scopes failed-delivery invalidation. Six OTP and two verified-subscriber acceptance tests pass; 1301 final regression tests excluding the unchanged volume case, typecheck/build, 24 static release contracts and dependency audit pass. Baseline volume exercised 25000 synthetic records. Synthetic backup/restore passes. All 34 browser cases pass across three engines and mobile WebKit. Code/evidence published at 3c6323ecb. Both fresh push and direct Canonical CI stop at startup_failure before jobs; production was not changed. Default-branch Python/archived-manifest alerts require separate triage. Email OTP and Apple are unconfigured in public readiness; Google/Microsoft configured does not prove authorization. Local n8n health passes; cloud and live business execution remain unverified. No real-customer write or production change. See checkpoints/2026-10-17-platform-audit.md.

# Latest checkpoint: 2026-10-14 public homepage SEO/GEO candidate (CI/deploy pending)

The public HRB landing had rich React UI but a blank server HTML root, no description/canonical/OG/structured data. A bounded change provides genuine Arabic first-response HTML for public /, metadata and 1200x630 image, Organization/SoftwareApplication/FAQPage JSON-LD, four management service headings and five FAQs, all synchronized with the existing React landing. Private app/login/API and sensitive root callbacks preserve their previous HTML; service worker navigation caching was hardened. Source CI on pre-image code cbe044e passed all required gates; final exact-SHA tests and safe production release remain pending. Last observed live SHA f9c4804b; no new deployment or real-data write is claimed. See checkpoints/2026-10-14-public-homepage-seo.md.

# Latest checkpoint: 2026-10-13 dual-path fabric accepted, publication blocked

Five business services have existing/native and nested hybrid selection with tenant-scoped durable choices, immutable idempotency and strict reference mapping contracts. Candidate f52b288642c8f54162e409698235afc1b0a4054a passed 1277 tests on 202 files, 128 authorization/isolation cases, 133 Python tests plus 40 subtests, and all 30 Chromium/Firefox/WebKit cases. TypeScript/build, disposable migrations and backup/restore PASS. The SSH release job failed before connection with "missing server host"; HRB705_SSH_HOST was unavailable. Desktop Commander ping recovered but command execution/read receipts remain unavailable; both n8n links return -32603. No new live release is claimed; f9c4804b26b51de636298621d96c6c96de7a24c0 is the last previously verified live SHA, not a fresh runtime observation. The attached c73a54e report is historical ancestor evidence, 769 commits behind the accepted candidate. Current provider operation, physical survey/iPhone/DVR/GPS and unified inbox acceptance remain unfinished/unverified. This task granted no real-data admission; Google Maps remains deferred. See checkpoints/2026-10-13-dual-path-fabric.md and evidence/DUAL_PATH_FABRIC_20261013.json.

# Latest checkpoint: 2026-10-12 social connection acceptance candidate
Existing provider setup now stays inside HRB; provider opening is separate and Snapchat is included for owner/tenants. 31 focused tests, TypeScript/build and 10 actual disposable PostgreSQL tests PASS. 27/27 browser tests PASS on Chromium/Firefox/WebKit; production publication pending. Automatic provider authorization, message delivery, store synchronization and social publication remain unverified/unfinished. See checkpoints/2026-10-12-social-acceptance.md.

# Latest checkpoint: 2026-10-12 PR74 production release verified

PR74 merged into canonical branch; application 71c53bfdeef7fb9fe909104d722cfd777971f2a0 deployed and verified at 2026-10-12T15:47:55Z. Full and deployed pnpm audit ZERO; 1259 PostgreSQL tests on 200 files with no skips, 18 three-engine browser checks, 128 authorization/isolation tests and 133 Python tests PASS. Canonical CI, backup/restore, migrations through 0070, host release, iOS compile and actual rollback simulations PASS. Public health/root/login, 24 routes, bundle/SHA parity, source cleanliness and anonymous denial verified. Engineer checkout digest and branch unchanged. SSH fallback no longer resets that checkout. Microsoft is PENDING_INVALID_CLIENT_SECRET and server Maps is DEGRADED_REQUEST_DENIED; factory DVR and physical iPhone acceptance remain unverified. This checkpoint is documentation-only after deployment and does not change the tested application release. See evidence/PR74_ACCEPTANCE_SECURITY_20261012.json.

# Latest checkpoint: 2026-10-12 shared QR intake candidate

Existing site-live task extended, not duplicated: native-independent QR camera/image scan and shared QR rendering; strict local input classification; eight concurrent invitation retries return one original grant. 25 QR tests, 12 legacy contracts, 38 PostgreSQL tests and mobile-size browser flow PASS. No new route/table/repository; Hik-Connect authorization remains unavailable. Protected publication pending. See checkpoints/2026-10-12-site-qr.md.

# Latest checkpoint: 2026-10-12 bounded tenant chat execution deployed

Application `990db164f1aab0bec5aaeba76be26fed4142553d` is deployed and verified. Canonical CI and host release gates each passed 1219 tests on 196 files; public bundle/source parity and anonymous denial on the new command APIs PASS. Existing /advisor executes eleven permission-bound native-API commands with inline missing-input cards and durable verified receipts. Real HTTP through the complete appRouter created a synthetic site, warehouse and inventory item in disposable PostgreSQL, with one effect on replay. Synthetic mobile-size browser interaction PASS. Physical factory cameras, actual customer/iPhone acceptance, arbitrary multi-action language and financial posting remain unverified or unsupported. No real customer data was changed. This is a documentation-only deployment receipt. See evidence/TENANT_COMMAND_RELEASE_20261012.json.

# Latest checkpoint: 2026-10-12 tenant chat execution candidate

Existing /advisor now dispatches eleven bounded commands through native APIs with inline missing-input cards, durable per-request replay protection and audit/readback receipts. TypeScript/build, 18 real disposable PostgreSQL tests, 33 parser tests, 7 advisor tests and synthetic Chromium chat interaction PASS. Fresh canonical CI and production release pending. Physical factory camera, arbitrary-language execution and real-client acceptance remain unverified. See checkpoints/2026-10-12-tenant-commands.md.

# Latest checkpoint: 2026-10-12 site live link deployed and verified

Application release `4aece70d637d72c9ef5d839cf2d7208ee479871d` passed 1167 PostgreSQL-backed tests on 194 files in both canonical CI and the host release gates. Production services, public asset/source parity, authenticated relay environment and anonymous RPC denial are verified. Actual synthetic browser media through UDP/TCP TURN and revoke/lease shutdown were tested separately. Physical iPhone, factory CCTV/vendor playback, automatic message delivery and live AI remain unverified. This is a documentation-only receipt, not a new application release. See evidence/SITE_LIVE_RELEASE_20261012.json and SITE_LIVE_RELAY_20261012.json.

# Latest checkpoint: 2026-10-12 site live relay verified; release pending

TypeScript and 12 isolated PostgreSQL authorization/TURN tests PASS. Actual native-browser synthetic video and recording through forced UDP and TCP TURN PASS; revocation and stalled-authorization lease stop both clients. Fixed overbroad IPv6 denial that rejected public IPv4. Existing development modifications privately preserved. Fresh full regression/production publication pending; physical iPhone, factory CCTV/vendor playback and live AI are unverified. See evidence/SITE_LIVE_RELAY_20261012.json.

# Latest checkpoint: 2026-10-12 site live link candidate

Provider-neutral QR/share/consent infrastructure and browser camera/screen media path prepared. TypeScript/build and 10 migration contracts pass; native DB, real browser media and publication pending. Vendor CCTV, relay and live AI remain unverified. See checkpoints/2026-10-12-site-live-link.md.

# Latest checkpoint: 2026-10-10 coordinator continuation candidate

28 specialist source inventories checked: 26 have files, market research lacks registered sources, tenant-context requires tenant sources. Eleven Python and nine focused TS tests, typecheck and application build PASS; regression 984 PASS with 163 explicit PostgreSQL skips. Local inference compiled for SSE/GCC8 and temporary loopback health PASS; compact retry returned a real response but repeated knowledge titles fail the new quality guard. Model availability is proven; planning quality is not approved. Persistent services and owner receipt permission changes rejected by automatic approval review and not applied. Application remains 15db7961a. See checkpoints/2026-10-10-coordinator-continuation.md. Historical entries follow.

# Latest checkpoint: 2026-10-10 independent first-agent maintenance deployed

Worker c7dde65aaa2129067be146309cad2b07a00cc888 installed separately on HRB705, running as nobody with read-only system protection and five-minute systemd timer enabled/active. Eight host tests PASS. Three official release feeds fetched. Installed worker ran in isolated network with empty environment and preserved local checks. Existing 29-source engine independently tested: 16 excerpts, 13 evidence refusals for the sample query, all 29 secret guards PASS. This is not 29 autonomous business agents. Owner console receipt binding, open web search, model analysis and repair execution remain pending. Application release unchanged at 15db7961a20c3f3543eff5b1290c8b6c3ed5016a. Evidence: docs/operations/evidence/PLATFORM_MAINTENANCE_20261010.json. Historical entries follow.

# Latest checkpoint: 2026-10-10 first-agent independent maintenance candidate

Live HRB705: 29 enabled source profiles; two n8n workflows active with saved/published versions equal; zero n8n credentials. Source engines tested with network namespace isolation and empty environment, including 29 secret guards. Eight maintenance worker tests PASS on host; three official feeds fetched. Independent systemd worker candidate prepared; production installation receipt pending. Business-agent intelligence, unrestricted web search and owner-console receipt binding remain unverified. Application runtime remains 15db7961a. See docs/operations/agents/platform-maintenance.md.

# Latest checkpoint: 2026-10-10 evidence worker source and canonical CI verified

Application SHA 3ab53e5aaaa8bf679e66ca6176725fdcc0ac3877 passed canonical CI 38028809757: 1143/1143 PostgreSQL-backed tests on 191 files, zero skips, including seven actual isolated-schema sensor/worker tests; typecheck/build, disposable migrations and backup/restore PASS. Security/tenant/identity checks PASS. Public HRB remains on 15db7961a with health HTTP 200; no release switch or worker activation claimed. Both HRB n8n links and the canonical workflow detail still return -32603. Twelve integration bundles remain catalogued/PENDING_RUNTIME_EVIDENCE; physical device MQTT, document notification engine, server library rollout and live forecasts remain unfinished. This checkpoint changes documentation only; tested application source remains unchanged. See evidence/EVIDENCE_SELFHOSTED_20261010.json. Historical entries follow.

# Latest checkpoint: 2026-10-10 evidence-bound sensor/task candidate

Owner requested code correction, real runtime proof and all added self-hosted libraries. GitHub canonical base 15db7961a is accessible with write permission; both HRB n8n links and the canonical workflow detail return -32603. Additive migration 0068 extends existing trust ledger/tasks, tenant-qualified immutable sensor readings, configurable freshness, temporal breach evidence, recovery and durable task receipts. Existing sensor page now distinguishes current, stale and unknown observations; this ingress is explicitly an authenticated USER observation, not a digitally signed physical sensor. All six task recipes are wired through an opt-in PostgreSQL worker with atomic effects and retry backoff. Local 7 policy tests and 3 simulation tests PASS; PostgreSQL integration, full typecheck/build and fresh canonical CI pending. Twelve integration bundles catalogued, not installed. HRB705 inventory/release, physical device MQTT and actual forecasts remain UNVERIFIED. No secrets, production admission or live service switch changed. See checkpoints/2026-10-10-evidence-selfhosted.md. Historical entries follow.

# Latest checkpoint: 2026-10-09 merchant report deployed; page review candidate

Report release 3f3665ed6 verified in production after 1121 PostgreSQL-backed tests. Existing PR65 page package now includes review repairs; fresh CI and publication pending. Fourteen placeholders remain, not verified ten. See checkpoints/2026-10-09-merchant-page-review.md. Historical entries follow.
# Latest checkpoint: 2026-10-09 public value copy and account label

Public landing now describes business outcomes without n8n/API/ERP/provider architecture copy. Hero: «نخفّف عبء الإدارة. ونضاعف قيمة العمل.» Account identity in the existing shell derives from auth.me email, including ferad@halavhrb.com when that account is signed in; no hardcoded owner grant or database rename. TypeScript TSX transpilation and server-render smoke checks PASS via scripts/check-public-copy.cjs (public copy, signup destination, separate owner/customer emails). Full typecheck/CI and production release pending. Both HRB n8n connections returned -32603 on read-only workflow discovery. No production change or live identity claim.

# Latest checkpoint: 2026-10-09 Shumoukh live service continuation

Live canonical identity 3f3665ed6 verified, owner factory admission locked, no go2rtc sources and saved recorder unreachable from bridge. Added official Salla dashboard entry separately from HRB setup and explained authorization requirement. 16 focused tests and repository TypeScript PASS; inactive-release precheck and canonical CI 37919934265 PASS. Production switch rejected by automatic approval review; current runtime unchanged. CCTV, Daftra, operational spatial E2E and outbound procurement remain unverified. See checkpoints/2026-10-09-shumoukh-live.md.

# Latest checkpoint: 2026-10-09 merchant business room candidate

Existing tenant advisor now has a dated, permission-scoped five-axis read-only report. Posted-ledger result is provisional, not operating profit/cash. 19 focused tests and TypeScript PASS; 969 non-DB tests PASS with 152 explicit DB skips. Full release gates pending. Five independent gates, financial close, knowledge and forecasts remain unimplemented. Existing easy-pages candidate is unmerged and retains 14 placeholders, not verified ten. See checkpoints/2026-10-09-business-room.md. Historical records follow.

# Latest checkpoint: 2026-10-08 owner n8n chat recovered; cloud binding pending

Live HRB705 inspection located @n8n/chat 1.40.3 and two uncommitted owner-chat files in /opt/hrb-engine; preserved the dirty checkout. Active 047060a58 release lacks this integration, and its owner-chat URL/secret are absent. Recovered owner-only integration on the canonical branch, repaired body action/history handling, isolated sessions, retained privacy/identity gates, and moved authentication out of prompt metadata. 18 HTTP tests, typecheck/build and frozen lockfile checks PASS; regression 940 PASS / 152 database-dependent skipped. Both cloud connectors still -32603; local n8n healthy with empty workflow inventory. Canonical CI 37719413556 PASS on application SHA 86e5d141e96590e102e5f27fe0fdf186982b68c6, including full PostgreSQL-backed quality, migration, backup/restore and build. Real Gemini binding and production release remain pending. See checkpoints/2026-10-08-owner-n8n-chat.md and evidence/OWNER_N8N_CHAT_20261008.json. Historical records follow.

# Latest checkpoint: 2026-10-08 integration interface verified; deployment approval blocked

Application commit 449acb5c72fa7191b68122f9e40bf42a6e9eb040: 35 focused tests and canonical CI 37715562905 (full typecheck/tests/PostgreSQL backup/restore/build), security/tenant/identity gates PASS. Corrected owner catalog tenant shortcuts, owner camera guidance, URL-linked setup/recovery and narrow-screen action wrapping. Clean detached HRB705 candidate prepared; dirty development checkout preserved. Existing active release remains 047060a58ef4d4bc13eef86af34a3c4937a04232. Automatic approval review rejected production service stop/migrations/release switch for lack of trusted explicit end-user authorization for this concrete mutation. Deployment did not run. Full interface installation/browser re-verification and provider operations remain unclaimed. See evidence/INTEGRATION_INTERFACE_20261008.json and checkpoints/2026-10-08-integration-interface.md. This documentation-only continuation does not change tested application source. Historical candidate entries follow.

# Latest checkpoint: 2026-10-08 integration interface candidate

Live owner catalog /admin/integrations incorrectly offered tenant /accounting; actual click returned scope denial. Corrected owner shortcuts and camera guidance, synchronized connector selection with router URL/history, added invalid-link/search recovery, clarified catalog-only status and wrapped mobile actions. 35 focused routing/navigation/isolation/render tests PASS; changed-file TypeScript syntax PASS. Full fresh canonical CI and production deployment pending. Both HRB n8n links return -32603 Internal error. No provider authorization, real-data operation or live synchronization claimed. See checkpoints/2026-10-08-integration-interface.md. Historical checkpoints follow.

# Latest checkpoint: 2026-10-07 auth UI continuation from PR #61

Resumed existing fix/auth-ui-direct-connections-20261007 branch at 43bfeb098; no new repository or task branch. Canonical CI #371 passed full quality/PostgreSQL migration/backup/restore/build gates on that prior head. Public runtime remains 2570c16ff; Meta start URL currently falls through to SPA HTML, not OAuth. Selected live process presence-only inspection found Meta app settings absent, S3 settings present, and NATS URL/token absent; no secret values read into output. n8n cloud account connectors both -32603; Opera connector UNAVAILABLE. Candidate retains Zod field validation, separate signup/login, fail-closed provider methods and customer-safe errors, with final customer copy cleanup and direct business-name schema validation. Production deployment and official provider authorization remain pending fresh gates. No external account token, camera footage, real-business data or messaging was processed.

# Latest checkpoint: 2026-10-07 owner content access deployed

Application release 2570c16ff466332df66afa5bd6a518b33f70c244 deployed and verified through canonical safe gates. 1069 PostgreSQL-backed tests on 182 files PASS, no skips; typecheck/build PASS. Actual owner local proofreading and WebP/MP4 processing, fixed platform audit scope, all original footer paths, old exact AI link correction and unchanged tenant access PASS. Public content page 200, exact content asset SHA match, anonymous new owner RPCs deny 403, core services active. Owner content entry: /admin/platform/content; mistaken /sectors/ai link receives an owner-only scope correction before tenant page mount. Tenant privilege boundaries remain unchanged. User's actual mobile session is UNVERIFIED because the cloud browser cannot open HRB (ERR_BLOCKED_BY_CLIENT); screenshot pathname is unavailable, so not all reported failures are claimed resolved. Evidence: evidence/OWNER_CONTENT_RELEASE_20261007.json. This checkpoint is documentation-only after the deployed application SHA. Following entries are historical.

# Latest checkpoint: 2026-10-07 owner content access candidate

The exact /sectors/ai link rejects the global owner by design because it is a tenant service; the previously supplied owner link was incorrect. Owner footer/control routes pass actual RBAC checks. Added a guarded /admin/platform/content surface with platformOwnerProcedure and forced platform scope for manually supplied HRB text/media. Existing customer gates remain intact. Server returns a scope-correct destination for the old exact AI link only to the authenticated owner; denied routes include home recovery. Typecheck and 53 focused tests PASS. Canonical database/full/actual-tool gates and deployment pending. Cloud browser ERR_BLOCKED_BY_CLIENT prevents verification of the user's mobile session. No claim that every reported route failure is reproduced or resolved. Following entries are historical.

# Latest checkpoint: 2026-10-07 local content integration deployed

Deployed 3d030a167c95b00482046a295c7627dcc3d2155e through canonical safe gates. Typecheck/build PASS; PostgreSQL 1063 tests on 181 files PASS without skips. Four admitted-router tests used actual local LanguageTool/Sharp/FFmpeg, verified permissions, tenant audit and valid downloadable WebP/MP4 bytes. Existing /sectors/ai now offers text proofreading, artifact proofreading and supplied image/video preparation for permitted admitted tenants. Public bundle/source/deployed identity PASS; root/login/content route 200; new anonymous procedures deny 401; application services/media worker healthy. No real social posting/camera/GPS ingestion or real-user browser interaction verified. Both n8n account connectors -32603. No new tables, credential changes, subscription activation or new software tool added. Evidence: evidence/LOCAL_CONTENT_RELEASE_20261007.json. Following source candidate text is historical.

# Latest checkpoint: 2026-10-07 content integration candidate

Existing content page/router now include local text proofreading and downloadable image/video preparation behind tenant/legal-admission/module/prepare permission. Worker runs loopback-only 18120 with size, concurrency, CPU/memory and protocol limits. 12 focused tests PASS; typecheck PASS before DB E2E addition. Canonical database/full/actual-tool E2E and production deployment pending. No social publication/camera authorization is claimed; both n8n connectors still -32603. PostgreSQL already owns scoped idempotency; absence of Redis linkage is not evidence of double financial posting. Ops commit 7dc2fe4 is separate from unchanged application release d9a60ddd.

# Latest checkpoint: 2026-10-07 self-hosted supporting tools

LanguageTool 6.8 (ar/en), go2rtc 1.9.14 and cache-only Redis 7.4.10 deployed loopback-only. FFmpeg 5.1.9/Sharp 0.35.5 source-built for host CPU; synthetic media PASS. 13 verification checks PASS, npm audit zero known dependency findings. Existing n8n/HRB/PostgreSQL healthy, application release unchanged. Traccar 6.16 PostgreSQL disposable test PASS, removed after receipt; not production. Frigate/Shinobi downloaded and static checks PASS but full startup blocked by PostgreSQL-only policy (SQLite/MariaDB). Live camera/GPS/social/store/accounting integrations remain unverified. See evidence/SELFHOSTED_TOOLS_20261007.json and checkpoints/2026-10-07-selfhosted-tools.md.

# Latest checkpoint: 2026-10-07 channel identity package and access blocker

Owner explicitly approved contact metadata push, identity updates, official authorization and messaging/publication tests. Push 1f2e49111 succeeded. Unified profile copy and account-type/test plan prepared. Facebook, TikTok and WhatsApp browser entry all returned ERR_BLOCKED_BY_CLIENT; Opera is not connected. External identity edits, API authorization, messages/publication and paid upgrades remain NOT_EXECUTED. No renewed blanket permission is needed; controllable authorized account access is missing. See HRB_COMMUNICATIONS_EXECUTION_20261007.md.

# Latest checkpoint: 2026-10-07 owner channel details received

Owner supplied business phone, corporate email, Facebook share link and screenshots for TikTok/WhatsApp. Metadata preserved in evidence/HRB_OWNED_CHANNELS_20261007.json. TikTok handle hrb705hala; WhatsApp screenshot retains Strange World / Worlld1200. Facebook canonical asset unresolved because public retrieval was blocked. No account renamed, created, authorized or messaged; live delivery/publishing remains UNVERIFIED. This supersedes the missing-contact blocker, not the provider-authorization blocker.

# Latest checkpoint: 2026-10-07 HRB self-service communications kickoff

Owner requested HRB-owned accounts first, then the same verified capabilities for tenants and delegated agency brands. Execution plan and read-only source audit cover 11 channels. Syntax/inventory assertions PASS; source references are hashed, not live-readiness evidence. Dirty /opt/hrb-engine was preserved. Existing text-production and connection tasks must be resumed; no accounts/messages/ad spend or production deployment occurred. Both Cloud n8n links returned -32603 during workflow/credential reads. HRB-owned corporate email, business phone, channel IDs and official authorizations remain unverified. See HRB_COMMUNICATIONS_EXECUTION_20261007.md and evidence/COMMUNICATIONS_SOURCE_AUDIT_20261007.json.

# Latest checkpoint: 2026-10-07 local n8n security upgrade verified

Local hrb-n8n upgraded from 2.29.10 to pinned 2.42.4 after private PostgreSQL/data backups, isolated restore, candidate migration/synthetic execution and paired database/data/image rollback tests passed. Live n8n health/readiness/UI 200; HRB services/root/login PASS; owner rows preserved; Compose image-only and loopback port preserved. First cutover auto-rolled back after a relocated Compose comparison omitted its environment/project context; corrected anchored comparison and second cutover PASS at 12:20:36Z. Local workflows/credentials remain 0. Cloud connectors still unverified (-32603). PostgreSQL16 compatibility-support warning recorded for separate maintenance. Evidence: evidence/N8N_SECURITY_UPGRADE_20261007.json. Historical candidate follows.

# Latest checkpoint: 2026-10-07 n8n security candidate

Local n8n 2.29.10 confirmed; latest tag is stale. 0 local workflows/executions; persisted MCP defaults disabled. Image-only 2.42.4 override prepared; 4 tests and runtime Compose preservation PASS. Cloud inventory blocked (-32603); migration/restore and live upgrade remain pending. No production mutation. See checkpoints/2026-10-07-n8n-security.md.

# Latest checkpoint: 2026-10-07 warehouse recordings and tenant support continuation

Latest owner instruction now permits factory-managed recording, saving and historical playback, superseding the earlier no-saving preference. Camera/warehouse links reuse the tenant support workflow; prefill does not submit a ticket or authorize a support session. Live video is blocked by unverified provider authorization and an unreachable saved recorder address; no stream or recording success is claimed. See checkpoints/2026-10-07-camera-warehouse-recordings.md. Published d9a60dddc6b9df24bbfc3851f3fab0fb830089bb after 1053/1053 isolated PostgreSQL-backed tests, typecheck, build, schema/backup/service gates and exact public asset checks passed. Evidence: evidence/CAMERA_WAREHOUSE_RELEASE_20261007.json. Signed-in mobile support submission remains unverified.

# Latest checkpoint: 2026-10-07 saved camera requests disabled in production

Published debb7dc215221fe83a7f406fba62c6fbccf272e7. Camera setup form removed; hik_connect saveSetup and beginConnection reject before writes. All 1053 tests passed with disposable PostgreSQL; source/build/schema/backup/services/public authorization component parity passed. Direct cloud authorization/live video remain unavailable pending supported Hikvision integration. n8n inventory blocked by connector internal error; no existing credential absence is asserted. See checkpoints/2026-10-07-camera-direct-authorization.md and evidence/CAMERA_DIRECT_RELEASE_20261007.json.

# Latest checkpoint: 2026-10-07 subscriber business camera setup published

Mobile camera setup entry is published at f4ca3e4db09efacc2fc45d9c40b2d1d2e54db85a after explicit owner approval. Scope includes factory, shop, warehouse and branches. All 1052 tests passed with disposable PostgreSQL; source/build/schema/backup/services/public camera chunk parity passed. The button saves a tenant-bound request through existing integration APIs. Provider authorization, live HRB playback and signed-in mobile interaction remain unverified. See checkpoints/2026-10-07-camera-mobile-link.md and evidence/CAMERA_MOBILE_RELEASE_20261007.json.

# Latest checkpoint: 2026-10-05 direct social links

See checkpoints/2026-10-05-direct-social-links.md. Eight direct external service links implemented separately from HRB setup. 12 targeted tests, typecheck and frontend build pass; publication pending.

# Latest checkpoint: 2026-10-05 customer connection repair

See checkpoints/2026-10-05-customer-connections.md. Tenant setup and templates persist; Salla/Zid/Telegram/WhatsApp identity probes are admission-gated and encrypted. 835 non-DB checks plus six isolated PostgreSQL checks pass. Canonical CI/deployment and customer-account/device end-to-end evidence remain pending; authenticated identity never claims synchronization readiness. Concurrent work is preserved.

# Latest checkpoint: 2026-10-05 content production

See checkpoints/2026-10-05-content-production.md. Text artifact production candidate and 7 behavioral checks pass; full CI/deploy/video/publishing/ad E2E pending. No live readiness claimed.

# Latest checkpoint: 2026-10-01 customer controls candidate

See checkpoints/2026-10-01-customer-controls.md. Fixes remove simulated role/usage/run state, connect permitted tasks and warehouse persistence, hide tenant-inappropriate owner links, and repair smart-capture route admission and first-photo startup. 802 non-DB tests plus 2 disposable PostgreSQL persistence tests pass; typecheck/build pass. Fresh CI/canonical merge/deployment and physical camera/storage/AI E2E remain pending. Concurrent live-source work is preserved.

# Latest checkpoint: 2026-10-01 live SaaS operations candidate

See `checkpoints/2026-10-01-live-saas-operations.md`. PR #51 carries canonical route reuse plus operations persistence through migration 0062. Review fixes now tenant-qualify all orchestrator child foreign keys, normalize route discovery, and stop project statistics from presenting unavailable summaries as zero. Initial CI and security review passed, but the changed review-fix head must rerun gates before merge. Production remains on `e84fdf0ab61f85e7965d3cac1f9779861be603ae`; migration 0062 is not yet applied in production and SHA parity remains open.

# Latest checkpoint: 2026-10-01 authorized readiness and Python security repair

See `checkpoints/2026-10-01-security-readiness.md`. Presence-only runtime inspection completed with explicit owner approval. SMTP, Google credentials and HRB S3 keys absent; other named settings present but E2E unverified. PyJWT upgraded; isolated audit has zero known findings, 23 auth tests pass and 128 canonical tests collect cleanly. Full CI pending; production parity remains open.

# Latest checkpoint: 2026-10-01 release identity guard

See `checkpoints/2026-10-01-release-identity.md`. Release directory label disagrees with live Git HEAD and source is dirty. Read-only identity gate and active-release rebuild protection implemented; 8 targeted tests pass. Production parity remains blocked; no new deployment claimed. Historical state follows.

# Latest checkpoint: 2026-09-27 navigation/login repair

See `checkpoints/2026-09-27-navigation-login-repair.md`. Additive changes tested locally; canonical CI/deployment pending. SMTP and Google configuration missing; factory entry and conversational AI unresolved. Historical state follows.

## One-tap role surfaces and guarded production request — 2026-09-07

- Audited the live public landing/login path and the canonical role surfaces at source head `4119c577a1777e5ae009f528866b270a24d6837e`.
- Prepared a single canonical change that removes the login page's simultaneous duplicate email forms, renders one chosen sign-in method at a time, and keeps verified Google, Microsoft, password and email-code paths separate.
- Reworked the tenant-administrator landing into at most five server-filtered goals; each goal reveals at most five existing, guarded destinations. No module, database, tenant, provider or parallel route was added.
- Reduced the platform-owner landing to five decision-oriented entries while preserving the existing server-authoritative `PLATFORM_OWNER_USER_IDS` plus admin-role boundary.
- Removed green/emerald/teal styling from the public entry, tenant dashboards and platform-owner surface in favor of the HRB blue/indigo/cyan palette; success and active states remain explicit in text and icons.
- Added a focused regression contract for progressive disclosure, route reuse, bounded choices, palette enforcement and absence of raw internal provider labels in the new role surfaces.
- Publication is requested through one canonical fast-forward only. Production success remains unclaimed until canonical CI, backup, PostgreSQL, service health, public route and exact deployed-SHA evidence pass.
- `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `DNS_CHANGE_BY_CODEX=0`; `PRODUCTION_SECRET_ROTATION=0`.

## Role-aware authority closure and blocked HRB705 publication — 2026-09-02

- Canonical branch `hrb-phase3-orchestration` was fast-forwarded (no force, no `main`) from `0ea67de02d6f69d6c2407c1571854acf8a23f31a` to tested source `498a3b35ee69ed6c2e4a6d462e46b2d4c1b9d820`.
- Authority routing is now explicit and server-authoritative: anonymous protected route -> `/login?next=...`; subscriber/user -> `/dashboard`; tenant/application owner or admin -> `/admin`; explicit HRB platform owner only (`PLATFORM_OWNER_USER_IDS` plus admin role) -> `/command`.
- A tenant admin is never promoted to HRB platform owner by role alone, and platform-only routes remain guarded server-side.
- GitHub Copilot paid review execution `33597832912` completed successfully and reviewed 8/8 changed files. Its browser-history finding was applied; its duplicate pnpm pin recommendation was executed, disproved by Actions (`Multiple versions of pnpm specified`), and corrected to the single exact `packageManager` source.
- Canonical CI execution `33598612678` is PASS: workflow definitions, HRB identity, PostgreSQL-only contract, migrations UP/VERIFY/DOWN, typecheck, live owner-admission gate, live owner-renter gate, 123 test files / 744 tests, PostgreSQL backup/restore, and production build.
- The canonical n8n workflow `cbTlesFIBQVsClM5` remains active. Its original deploy command was restored byte-for-byte and published as active version `108f70db-17fd-4642-9e10-49d39446fe7f`; the receipt renderer was hardened to expose node JSON instead of emitting a blank receipt.
- Production executions `28398`, `28399`, `28400`, and the read-only SSH diagnostic `28401` all entered the SSH error path before the first remote command. This isolates the production blocker to the n8n credential/connection `SSH Password account` for HRB705.
- Public `https://hrb.it.com/login` still returns HTTP 200, but the served index retains the prior modification timestamp; therefore it is availability evidence only, not proof that `498a3b...` is deployed.
- No database mutation or real-customer operation was executed. Deployment parity is **BLOCKED_CONNECTOR**, not completed.
- Required continuation: reconnect or repair the existing n8n `SSH Password account` for HRB705, then re-run the same canonical workflow and require `BACKUP=PASS`, `PREFLIGHT=PASS`, exact `DEPLOYED_SHA`, active services, local/public HTTP 200, and `DEPLOY_RESULT=PASS`.

## Split canonical HRB705 repair/deploy path — 2026-09-01

- Canonical workflow `cbTlesFIBQVsClM5` is now active as version `ce61ed35-8133-4bc1-beb1-a4efe0eda0f5`.
- The recoverable PostgreSQL mount repair and the previously proven deploy command are separate sequential SSH nodes in the same workflow; validation produced no warnings.
- Direct chat execution `28305` was trigger-only and is excluded from deployment evidence. This fast-forward commit invokes the production GitHub-push trigger for the split path.
- Publication remains `VERIFYING`; no successful claim is made before SSH, PostgreSQL, deployed SHA and public route receipts.

## Canonical n8n execution-path repair — 2026-09-01

- The owner explicitly approved rewiring the existing canonical n8n deployment workflow and executing the HRB705 production repair/deployment after the operational risks were disclosed.
- Workflow `cbTlesFIBQVsClM5` was atomically rewired to a fresh credential-backed SSH node, validated without warnings, and published as active version `212f464f-6774-4b0d-a566-de1964d50be1`.
- Direct chat execution `28302` still produced a trigger-only receipt, so it is not counted as SSH or deployment evidence.
- This fast-forward state commit intentionally enters the repaired workflow through its canonical GitHub-push trigger; production remains `VERIFYING` until server, PostgreSQL, SHA parity, rollback, and public-route receipts exist.
- No `main`, force push, alternate repository/branch/domain/database, real customer data, DNS mutation, or secret rotation is involved.

## Production publication resumption — 2026-09-01

- The owner explicitly approved the recoverable HRB705 PostgreSQL `init.sql` mount repair and canonical production deployment after the prior failure and risk were disclosed.
- Canonical source remains `halavhrb-core/hrb-engine` / `hrb-phase3-orchestration` at `1c6dad0e1ada6657f1797bd6fe1be10f0cc94d08`. No `main`, force push, alternate repository, alternate branch, alternate domain or MySQL path is involved.
- Owner-supplied Namecheap screenshots show the `@`, `ai` and `www` A records set to the HRB705 public address. DNS propagation and live HTTPS still require executing verification; a screenshot alone is not a runtime PASS.
- Direct MCP executions `28298` and `28299` produced trigger-only receipts and did not prove SSH execution or deployment. They are not counted as deployment evidence.
- The existing canonical n8n workflow `cbTlesFIBQVsClM5` contains an active backup-based repair for the prior PostgreSQL mount-type defect. This state/ledger fast-forward commit is used to enter that workflow through its canonical GitHub-push trigger.
- Publication remains `VERIFYING` until PostgreSQL, migrations, `hrb-platform`, `hrb-frontend`, GitHub/deployed SHA parity, public root, `/login`, critical routes and rollback protection are evidenced.
- `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `DNS_CHANGE_BY_CODEX=0`; `PRODUCTION_SECRET_ROTATION=0`.

## Integration control-surface wiring — 2026-08-29

- Connected the existing guarded `/integrations` center to the tenant dashboard, sovereign command center, and Settings. The owner connector catalog remains a separate governance surface instead of replacing the live connection center.
- The integration screen continues to read `integrations.connectionCenter`, starts tracked hand-offs through `integrations.beginConnection`, and uses `msOAuth.getLoginUrl` for Microsoft. It cannot promote a provider to `ACTIVE` in the browser and does not return connector configuration or secret values.
- Added a source contract covering route registration, navigation discovery, canonical router registration, tenant predicates and fail-closed authorization state.
- Source validation/deployment receipt is pending the existing canonical gate after push. No external provider, production credential, customer record or real-data flow was opened by this wiring change.
- `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `EXTERNAL_CONNECTOR_READS=0`; `EXTERNAL_PAYMENT_EXECUTION=0`.

# Current state

## Retail device path and canonical-source check — 2026-09-03

- The canonical branch was restored fresh at `a40c1f9fe8d66e9ac88d3c38ccb975a243aea66a`, then rebased cleanly on the concurrent canonical UI commit `2e8a1fe59ff33c69c468ddc57b63644cae7c8dd5`. It contains the earlier operational-event, retail-controls and optional-connector catalog commits as ancestors. No parallel repository, branch, tenant database or POS writer was created.
- Owner-supplied equipment photos identify a Dell POS workstation, a USB barcode-reader form factor, and `PROPOS PP9000EU` receipt printer hardware. The official product page lists 80 mm thermal paper, USB/Ethernet variants and 250 mm/s print speed; physical installation, driver installation and printing were not performed from this environment.
- The canonical Pocket POS scanner now records a rapid keyboard-wedge scan as `KEYBOARD_WEDGE_SCANNER`, rather than incorrectly describing every wired reader as Bluetooth or recording manual Enter input as a scanner. Phone camera scanning remains `MOBILE_CAMERA`; visible-button entry remains `MANUAL`.
- The platform-owner `/command` screen remains the existing single canonical control surface. Its current integration contract requires its unified navigation entry; no parallel owner console, retail route or database was added. The role and tenant guards remain server-authoritative.
- Fresh local PostgreSQL 16.15 provisioning applied migrations through `0058` and found 186 public tables. The full current PostgreSQL suite passed `778/778` before the clean rebase; current-head navigation, connector and Pocket POS contract checks passed `17/17`, and TypeScript and production build passed. The temporary local test database is pending teardown after the source commit.
- Public `https://hrb.it.com/` returned the landing page, but its served JS asset name (`index-CSTjHPvk.js`) did not match the current local canonical build (`index-CbMFb4Cw.js`). It is therefore **availability evidence only**, not deployed-SHA parity. No production, HRB705, SSH, n8n, live POS, camera, printer, or real business data was accessed.
- Evidence: `docs/operations/evidence/RETAIL_POS_DEVICE_SETUP_20260903.md`.
- `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `PHYSICAL_DEVICE_CONNECTIONS=0`; `EXTERNAL_CONNECTOR_READS=0`; `PRODUCTION_DEPLOYMENT=0`.

## Emergency mobile POS continuity — 2026-09-03

- Closed the documented continuity gap in canonical Pocket POS: a failed checkout can now be stored as a local pending sale, bounded to the tenant, signed-in user, branch and cash drawer. The original `saleRef` is retained when the cashier later selects synchronization, so the server-side unique key and transaction prevent duplicate stock deduction.
- Deferred operations are not sales until the server accepts them. HRB never deducts stock, posts a financial journal, creates a fiscal invoice, opens a cash drawer or executes a payment from local pending state. The active cashier scope, branch, drawer, stock and idempotency checks all run again at synchronization.
- The migration reconciles `KEYBOARD_WEDGE_SCANNER` for USB or Bluetooth readers with the existing legacy `BLUETOOTH_SCANNER` provenance. A direct PostgreSQL test proved acceptance of both allowed sources and rejection of an arbitrary source kind.
- The mobile/browser route remains `/retail/pos`; the browser service worker caches application shell only and does not cache API, authentication or business data. This supports device-failure continuity after the page is opened, without creating an offline inventory authority or a parallel POS database.
- Local validation: focused emergency queue/Pocket POS/migration gate tests `18/18 PASS`; full PostgreSQL 16.15 synthetic suite `785/785 PASS`; TypeScript and production build passed. No device, printer, remote-desktop account, HRB705, production, camera, customer, inventory, POS or financial data was accessed.
- Evidence: `docs/operations/evidence/EMERGENCY_MOBILE_POS_CONTINUITY_20260903.md`.
- `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `PHYSICAL_DEVICE_CONNECTIONS=0`; `PRODUCTION_DEPLOYMENT=0`.

## Retail Wi-Fi print bridge decision — 2026-09-03

- Added a browser-print action to the canonical Pocket POS receipt card. It becomes visible only after the server returns a confirmed operational receipt number; it opens the operating-system print dialog and never treats an unconfirmed queued sale as a fiscal invoice or printed completion.
- Added the owner-optional `retail_local_print_bridge` catalog option. It is explicitly a local output choice, not a read-only data provider contract. HRB stores no printer name, network address, device credential or driver setting, and a tenant is never required to choose it.
- The owner-supplied `PROPOS PP9000EU` page documents USB+Ethernet/USB variants and 80 mm thermal paper, but does not evidence native Wi-Fi or AirPrint. Direct iPhone printing requires an AirPrint-capable printer or print server on the same Wi-Fi; a local bridge requires a separately installed and tested local application. Neither was installed or contacted here.
- Focused TypeScript, Pocket POS and owner-catalog contract tests passed after the change. No physical printer, scanner, router, remote-desktop session, production endpoint or real business data was accessed.
- Evidence: `docs/operations/evidence/RETAIL_WIFI_PRINT_RESEARCH_20260903.md` and `docs/operations/evidence/RETAIL_WIFI_PRINT_BRIDGE_20260903.md`.
- `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `PHYSICAL_DEVICE_CONNECTIONS=0`; `PRODUCTION_DEPLOYMENT=0`.

## Owner device-continuity self-setup — 2026-09-03

- Added an owner-only device-continuity guide to the existing connector catalog. It explains mobile fallback, barcode capture, print verification and an optional local print bridge as tenant choices. It does not create a second POS, device registry, source connection or visible employee setup surface.
- The cashier Pocket POS now displays concise device-failure guidance: use the mobile camera when the wired USB reader remains attached to the failed workstation; use a tested USB/Bluetooth reader only with a compatible host; begin printing only after the confirmed receipt number appears. The cashier cannot view owner device guidance or connector contracts.
- Focused owner-guide, Pocket POS and platform-owner isolation contracts passed, as did TypeScript and production build. No physical device, Wi-Fi/router, printer, scanner, customer, business record, production system or remote-desktop account was accessed.
- Evidence: `docs/operations/evidence/OWNER_DEVICE_CONTINUITY_SETUP_20260903.md`.
- `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `PHYSICAL_DEVICE_CONNECTIONS=0`; `PRODUCTION_DEPLOYMENT=0`.

## Zero-touch visual operations — 2026-08-28

- Added metadata-only camera/POS/inventory correlation in migration `0054` and `retailClosureAutomation.visual`.
- An unmatched item exit now enters seven automatic reconciliation gates and creates an owner-only alert only after its observation/retry window. Human capture is limited to one or two initial-inventory passes and genuinely obscured zones; there is no recurring 12-hour capture.
- HRB stores hashes and reduced metadata, not continuous media, faces, biometrics, plates, audio, credentials, RTSP URLs or Base64.
- Attendance cannot become `PRESENT` from one source; independent-source quorum remains mandatory.
- Five source gates, two isolated blind reports and a final control comparison are built. Mismatch retries automatically up to seven attempts; green means verified equality and red is owner-only after persistence. PostgreSQL/typecheck/full tests/build remain pending a new current-head preflight.
- `REAL_CAMERA_READS=0`; `REAL_POS_READS=0`; `REAL_INVENTORY_READS=0`; `REAL_DATA_WRITES=0`; `CAMERA_MEDIA_INGESTION=0`.
- Evidence: `docs/operations/evidence/ZERO_TOUCH_VISUAL_OPERATIONS_20260828.md`.

## Owner connector catalog and real-data readiness — 2026-08-28

- Added the owner route `/owner/connector-catalog` in commit `1cc6e362ce7fe5cd906266bcd04af407446bb4dd` and exposed it from institutional settings. The catalog describes optional `RETAIL` service classes: generic POS, generic ERP/accounting, ONVIF NVR, sensors, signed exports and a custom read-only provider. No customer is forced to use a named vendor or a connector to run the base platform.
- A business owner can register a non-secret provider label against a pre-existing read-only source profile and revoke an optional contract. Provider contracts remain tenant-confined and progress through `PENDING_VENDOR_EVIDENCE -> SYNTHETIC_TEST_READY -> APPROVED_READ_ONLY`; the old direct profile activation endpoint remains fail-closed.
- `integrations.connectionCenter` no longer returns the `config` column to the browser. A tenant integration manager can request or cancel a hand-off but cannot assert `ACTIVE` manually; only server-held verification is allowed to attest a live state in a later provider-specific implementation.
- Local validation: migration `0048` applied onto a disposable PostgreSQL database; focused catalog/route/integration/retail tests 12/12 passed; full PostgreSQL suite 657/657 passed; TypeScript and production build passed. The temporary database was removed after tests.
- **Real data is still not admitted for any named provider in this task.** The exact vendor/edition, official API or signed-export specification, least-privilege scope, legal/retention decision, owner source authorization and provider-specific health receipt are absent. `REAL_DATA_READS=0`; `REAL_DATA_WRITES=0`; `EXTERNAL_CONNECTOR_READS=0`; `EXTERNAL_PAYMENT_EXECUTION=0`; `CAMERA_MEDIA_INGESTION=0`.
- Evidence: `docs/operations/evidence/OWNER_CONNECTOR_CATALOG_AND_REAL_DATA_READINESS_20260828.md`.

## Retail operational controls — 2026-08-28

- Added one canonical supermarket operating-control path in commit `9d541538b4670b2ac9afdfd70e391d92b3a27bb7`: tenant/user-bound role scopes, branch/warehouse/drawer limits, expiry/revocation and owner-only decision receipts. The server uses the active tenant membership role for delegated UI/module permissions; the browser never supplies tenancy or a role.
- Added a purchasing sequence `request -> owner decision -> receipt -> independent accountant match -> payment request`; the requestor cannot approve, a receiver cannot match their own receipt, a cashier cannot review their own shift, and no route executes a bank payment. Payment stays `APPROVED_FOR_EXTERNAL_EXECUTION` until a separately approved financial connector exists.
- Replaced the non-functional POS/purchase-order placeholders with the guarded `/retail/operations` workspace. It presents only role-scoped data: the owner gets the decision shell/assignment queue, cashier-buyer gets own requests, and central accountant gets the match queue. Approver identity does not appear in requester responses.
- Added provider-contract gates for `SHAMEL`, generic POS, ONVIF NVR, sensors and signed exports. A profile can be marked locally active only after documentation hash, synthetic evidence and business-owner approval; the old direct activation endpoint now fails closed. `ACTIVE` does not claim a provider was contacted, and write-back remains disabled.
- Local evidence: PostgreSQL provisioner applied migrations `0045`–`0047` to a disposable database (151 tables); retail contract 4/4, native retail PostgreSQL 3/3, full PostgreSQL suite 654/654, and production build passed. The disposable database and role were removed. The unauthenticated `/retail/operations` route returned the existing public entry instead of disclosing data.
- `REAL_DATA_WRITES=0`; `EXTERNAL_CONNECTOR_READS=0`; `EXTERNAL_PAYMENT_EXECUTION=0`. No production system, source credential, bank, camera media, plate/face/biometric data, POS record, accounting record, supplier record or employee record was accessed.
- Provider-specific production connection remains blocked until the owner identifies the exact vendor/edition and supplies official interface documentation and lawful source authorization. The public sites for similarly named "المحاسب الشامل" products did not provide a usable API/webhook contract. See `docs/operations/evidence/RETAIL_OPERATIONAL_CONTROLS_20260828.md` and `docs/operations/evidence/RETAIL_CONNECTOR_RESEARCH_20260828.md`.

## Operational event connector layer — 2026-08-28

- Added one tenant-confined operational event layer above the existing source mirror, Owner Smart Read, admission, RBAC, audit and canonical review path; no parallel event store, connector portal, tenant, database, branch or repository was created.
- The guarded owner page at `/owner/operational-events` is discoverable from Settings. It supports POS, camera, sensor, ERP, local-agent and signed-batch profile types only through already registered `READ_ONLY` source mirrors with write-back disabled. A profile starts `PENDING_APPROVAL`; an owner confirmation changes only the profile state and never declares a provider connected.
- Events carry reduced metadata and a hash only. Source code and PostgreSQL constraints reject images, video, audio, media URLs, Base64, number plates, facial/biometric fields, credentials, secrets and write-back. Vehicle/POS time-window correlation is `REVIEW_REQUIRED` by default and can neither create invoices/journal entries/payments nor alter any source system.
- Native PostgreSQL 16.15 evidence: migration `0044` applied after a real composite-FK target defect was repaired; all four tables, three tenant-qualified foreign keys, media check constraint and required index were verified. Contract tests 5/5 and native event tests 3/3 passed; full suite with disposable PostgreSQL passed 647/647, TypeScript and production build passed.
- `REAL_DATA_WRITES=0`; `EXTERNAL_CONNECTOR_READS=0`. No provider named الفوري or الشامل was connected or claimed connected because a verified provider contract and owner authorization were not supplied. Real surveillance and financial source data remain subject to Legal Data Admission, a provider-specific read-only adapter, source authorization, retention approval and a production admission decision.
- The layer and its evidence were pushed safely as fast-forward commit `101050d4f9a50bcfb76c852d96a59a9a12a48167` to `hrb-phase3-orchestration`. The PR head follows this branch; no workflow, production service, external provider, or GitHub Actions setting was changed.

Detailed evidence: `docs/operations/evidence/OPERATIONAL_EVENT_CONNECTOR_LAYER_20260828.md`.

## Independent gap hunt and closure — 2026-08-26

- Independently opened the local application with the default browser and inspected the Arabic RTL landing, public agent selection, trial CTA, company/individual account selection, synthetic registration validation and explicit verified-registration block. Protected data-entry and sector routes remained protected when unauthenticated; no real user or customer data was entered.
- Closed a native PostgreSQL migration defect missed by prior static evidence: `0043` referenced tenant-qualified foreign-key tuples without an explicit unique target. The migration now establishes `source_mirror_connections_tenant_connection_uq` and `owner_source_handoffs_tenant_handoff_uq` before dependent foreign keys, and the static gate/contract now enforce both.
- Converted `hrb-brand-identity-cleanup.yml` from a push-triggered branch-writing normalizer into a read-only canonical verification gate. This prevents autonomous commits racing the branch’s existing verification and deployment cycle while preserving identity enforcement.
- Independent validation: targeted sector/flexible/tenant/security journeys 61 passed with 20 explicit database skips; repaired smart-read contracts 19/19 passed; full Vitest 551 passed with 83 explicit DB skips and 0 failures; TypeScript, build, PostgreSQL-only contract, `0042`/`0043` static checks, branding gate and diff check all passed.
- Native PostgreSQL is now proven in a disposable local PostgreSQL 16.15 environment: the canonical provisioner applied all migrations through `0043`, `0042`/`0043` tables and composite-FK indexes verified, 32 selected native database tests passed, a 25,000-record synthetic staged/reconcile/scoped-rollback volume journey passed, and the full suite with `DATABASE_URL` passed 639/639. The disposable database and role were dropped after verification.
- Verified owner registration still requires the configured identity channel; the owner-smart-read connector remains fail-closed without a provider-specific approved connector. Mobile visual validation is unproven because default-browser viewport emulation was unavailable. The source, migration, synthetic PostgreSQL tests and evidence were pushed safely to `b42d700b21c6bee9a8f2bb86741c9a9253bed86f` and PR #7 was updated. The single deferred change is `.github/workflows/hrb-brand-identity-cleanup.yml`, preserved in `hrb-workflow-deferred.bundle` because the GitHub App installation lacks the `workflows` write permission; GitHub Actions billing is separately locked, so no remote-CI execution is claimed.

Detailed evidence: `docs/operations/evidence/INDEPENDENT_GAP_HUNT_20260826.md`.

## Owner Smart Read Layer — 2026-08-25

- Added a tenant-bound Owner Smart Read Layer above the existing business-passport, source-mirror, source-provenance, `intake_*`, audit, reconciliation and Legal Data Admission path; no parallel portal, engine, tenant store, database, domain, branch or repository was created.
- A tenant administrator can issue a one-time, hashed, 5–60 minute, revocable owner source handoff for exactly one registered read-only source mirror and the declared `INVENTORY`, `ACCOUNTING`, and/or `ADMINISTRATION` domains. The new `/owner/connect-source` page is guarded by Settings RBAC and never collects provider passwords or presents remote-control access.
- Consumption is intentionally fail-closed: absent a provider-specific approved adapter, it records `CONNECTOR_NOT_CONFIGURED`, not a connection. Write-back remains disabled and accounting journal/payment writes are absent from this layer. NewPoint has no configured connector in the current task configuration.
- Verification: targeted tests 19/19 PASS; `pnpm check` PASS; full Vitest 551 passed with 83 explicit DB skips and 0 failures; build PASS; PostgreSQL-only contract PASS with 0 violations; `0043` static integrity PASS; diff check PASS.
- `REAL_DATA_WRITES=0`. No production, HRB705, SSH, browser session, provider credential, owner account/device, object storage, NewPoint, external connector or real business data was used. Real data remains locked by Legal Data Admission; a real connector also requires provider-specific official documentation, least-privilege owner authorization, and disposable PostgreSQL synthetic evidence.

Detailed evidence: `docs/operations/evidence/OWNER_SMART_READ_LAYER_20260825.md`.

## Flexible Data Onboarding source closure — 2026-08-25

- Performed a no-rebuild closure review of the canonical flexible-onboarding, Ingestion Core, source/tenant evidence, migration `0042`, RBAC and `/onboarding/data`/`/setup/template` surfaces. No alternate engine, tenant store, database, branch, repository, domain, MySQL path, hard deletion, real data or external connector was added.
- Closed four local source gaps: Settings now links the guarded data-entry route; resumed staging uses a tenant/batch locked cumulative record ordinal; apply requires `REVIEW_REQUIRED`; and spare-parts/grocery/inventory duplicate handling uses `DO NOTHING` plus tenant-local lookup. Only a new local item becomes a `WRITTEN` batch-owned canonical receipt; existing items become `ACCEPTED` and are never labelled rollback-owned.
- Verification: `pnpm check` PASS; flexible/tenant/writer/reconciliation targeted suite 10 passed with 9 explicit DB skips; full Vitest 548 passed with 83 explicit DB skips and 0 failures; build PASS; PostgreSQL-only contract PASS with 0 violations; `0042` static verification PASS; diff check PASS.
- `REAL_DATA_WRITES=0` and `EXTERNAL_CONNECTORS_USED=0`. Native 0042 UP/VERIFY/DOWN and synthetic database writer/reconciliation evidence remain `BLOCKED_ENVIRONMENT_GATE`: no disposable PostgreSQL `DATABASE_URL` or PGlite exists in this sandbox. This is not claimed as a native database PASS.

Detailed evidence: `docs/operations/evidence/FLEXIBLE_DATA_SOURCE_CLOSURE_20260825.md`.

## Flexible Data Onboarding Engine — 2026-08-25

- Extended the single canonical tenant, sector-template, inventory, supplier, warehouse, `intake_*`, reconciliation, audit and Legal Data Admission path with `CREATE_FROM_ZERO`, `GUIDED_STOCK_FILL`, and `SMART_MIGRATION_LAYER`. No second import engine, catalog, inventory store, database, domain, repository or branch was created.
- Added global automotive-parts and grocery identity references while keeping all commercial data (quantity, cost, sell price, supplier, warehouse/bin and transactions) tenant-local. Matching is deterministic and conservative: `EXACT_MATCH`, `HIGH_CONFIDENCE`, `REVIEW_REQUIRED`, or `NO_MATCH`; ambiguity never auto-merges.
- Added tenant-bound one-time migration passes, manifest/chunk hashes, ordered checkpoints, replay protection, object-reference abstraction and a mobile-first RTL start screen. The pass is upload-only and explicitly denies remote desktop, inbound access, shell access and browser/device browsing. Unconfigured object storage fails closed.
- Added allowed canonical writers for local catalog binding, inventory/spare-part/grocery opening records, warehouse reference, supplier and price/cost evidence. Financial journals/payments remain fail-closed. Pre-apply rollback is auditable and non-destructive; post-apply reversal requires receipt review to protect pre-existing records.
- Local verification: targeted flexible/onboarding/template tests 18/18 PASS; `pnpm check` PASS; `pnpm test` 547 passed with 83 explicit DB skips and 0 failures; `pnpm build` PASS; PostgreSQL-only contract PASS with 0 violations; `git diff --check` PASS.
- `REAL_DATA_WRITES=0`. No production, HRB705, SSH, `hrbctl`, browser session, object storage, source-system credentials, external connector or real business data was used. `@electric-sql/pglite` and a disposable PostgreSQL `DATABASE_URL` were unavailable; no native 0042 UP/VERIFY/DOWN result is claimed, and that gate remains required before real-data admission.

Detailed evidence: `docs/operations/evidence/FLEXIBLE_DATA_ONBOARDING_ENGINE_20260825.md`.

## Onboarding tenant-integrity closure — 2026-08-25

- Reviewed the sector-template and zero-friction onboarding work already present at `44daefb6754f53b23051070b24a5691010ad12ba`; no feature or platform was rebuilt.
- Closed two verified gaps in source commit `e7299846540d51cb4d6d51b057241965feacfa23`: moved pnpm patches/overrides to root `pnpm-workspace.yaml`, and added migration `0041_onboarding_tenant_integrity.sql` for database-enforced canonical tenant, same-tenant actor, and same-tenant evidence references.
- Independent repair-scope verification: static contracts 3/3 PASS; isolated database tests 4/4 PASS; disposable PGlite gate 46 migrations / 129 tables / UP-VERIFY-DOWN PASS; TypeScript and production build PASS; hermetic regression 523 passed / 83 explicit DB skips / 0 failed; PostgreSQL-only contract 0 violations; frozen lockfile policy 850 entries PASS.
- The supplied sector-template evidence remains a separate base-SHA result: targeted 34/34 and full Vitest 538 passed / 79 explicit DB skips / 0 failed.
- `REAL_DATA_WRITES=0`. No production, HRB705, SSH, `hrbctl`, external connector, or real business data was used. Read-only/staging-only connector and universal-writer gates remain unchanged.

Detailed evidence: `docs/operations/evidence/ONBOARDING_TENANT_INTEGRITY_20260825.md`.

## Sector Template Setup Engine — 2026-08-25

- Extended the existing tenant settings, role-template, source-mirror, legal-admission, `intake_*`, reconciliation, and audit paths with one composable sector-template and setup-progress engine; no second platform, branch, database, domain, onboarding store, or import engine was created.
- Added ten allowlisted sector templates, including first-class Supermarket/Grocery and Spare Parts patterns, a dynamic bounded capability registry derived from the canonical module catalog, and tenant-bound draft/application flow. Applying modules remains legal-admission and tenant-admin/RBAC gated; it writes no business records.
- Added ten idempotent setup steps with server-persisted states. Read-only source-mirror registration can record only `DISCOVERED`; module auto-discovery supplies reviewable suggestions and explicitly never auto-applies modules or reports an external connection. Reconciliation exception counts come only from existing intake evidence.
- Local verification: targeted 34/34 tests PASS; `pnpm check` PASS; `pnpm test` 538 passed with 79 explicit DB skips and 0 failures; `pnpm build` PASS; PostgreSQL-only contract PASS with 0 violations; `git diff --check` PASS.
- `REAL_DATA_WRITES=0`. No production, HRB705, SSH, browser session, provider credential, official lookup, or accounting/POS/GPS/camera/bank/customer-system connector was used or claimed connected. Universal records remain `staging_only` until a dedicated tenant-safe writer and synthetic database evidence exist.

Detailed evidence: `docs/operations/evidence/SECTOR_TEMPLATE_SETUP_ENGINE_20260825.md`.

## Zero-friction onboarding and smart integration — 2026-08-25

- Extended the canonical HRB ENGINE tenant, admission, RBAC, `source_registry`, `intake_*`, and Smart Edge path; no second platform, branch, database, or import engine was created.
- Added guarded `QUICK_LOGIN` / `EXPLORATION` / `REAL_BUSINESS_ACTIVATION` entry policy, 30-day same-tenant trial entitlement, tenant-scoped role templates, hashed business-prefill requests, expiring business-passport references, read-only source mirrors, universal staging-only intake contracts, and a compliance credential/expiry registry.
- The new settings, activation, role, and compliance UX removes static company/compliance/connection claims and exposes loading, error, empty, legal-admission, and external-gate states. Generic canonical writes for universal entities fail closed with `CANONICAL_WRITE_NOT_CONFIGURED` until a dedicated tenant-safe writer exists.
- Local verification: targeted onboarding tests 27/27 PASS; `pnpm check` PASS; `pnpm test` 531 passed with 79 explicit DB skips and 0 failures; `pnpm build` PASS; PostgreSQL-only contract PASS with 0 violations; `git diff --check` PASS.
- `REAL_DATA_WRITES=0`. No production, HRB705, SSH, browser session, customer connector, provider credential, or external identity/registry/POS/GPS/camera/insurer path was used. Those integrations remain external gates and real-data admission still requires the existing legal/operational approval.

Detailed evidence: `docs/operations/evidence/ZERO_FRICTION_ONBOARDING_20260825.md`.

## Manus final local verification — 2026-08-25

- Verified the canonical Codex closure base `29f3f626aaa056302c510bbe0ee7a999ed2581b7` locally without production, HRB705, SSH, `hrbctl`, browser access, or real data.
- Preserved the prior Manus security/governance surfaces and Codex closure work; targeted UI/navigation/governance tests passed 24/24.
- Found one routed fake-readiness regression in `/insurance`: hardcoded policy, insurer, coverage, shipment, claim and browser-only OTP success appeared operational with no server integration. It is now replaced by the fail-closed `INSURANCE_INTEGRATION_NOT_CONFIGURED` boundary; no policy, OTP, shipment or claim is manufactured in the browser.
- Full local verification after the repair: `pnpm check` PASS; `pnpm test` 522 passed, 79 explicitly database-skipped, 0 failed; `pnpm build` PASS.
- `REAL_DATA_WRITES=0`. This does not claim insurer E2E, production deployment, legal certification, or removal of owner-managed external gates.

Detailed evidence: `docs/operations/evidence/MANUS_FINAL_VERIFICATION_20260825.md`.

## Codex source closure for data admission — 2026-08-25

- Canonical branch: `hrb-phase3-orchestration`.
- Source-fix chain: `a2c9e715b1fcb49c896a1f887e9c3ac1f09ae224` →
  `b56551a8b0d0a0edb423019ed82ed2448cf61efb` →
  `df214c50f2c186fcabe359687c8ae0bf3c190ec9`.
- Typecheck and production build pass. The hermetic run passes 520 tests and correctly
  skips 79 database tests; the isolated PostgreSQL/WASM run passes 596/596 current tests
  across 242 suites, excluding only the unchanged 25,000-record volume case whose
  existing canonical evidence is already PASS and is not repeated.
- Forty-three PostgreSQL migrations applied to a disposable database, seven retired
  MySQL migrations were rejected from the path, and UP/VERIFY/DOWN passed with 120 tables
  at the verification point.
- Synthetic Owner → Property → Unit → Renter → certified Lease → read-back → tenant
  isolation → reconciliation → rollback passed. Accounting, inventory and customer
  real-data schemas and fail-closed admission boundaries are present.
- Python tests pass (124 tests plus 40 subtests); Ruff, Bandit, `pip-audit`, `pnpm audit`,
  PostgreSQL-only contract, workflow validation, branding, consolidation validation,
  shell syntax and `git diff --check` pass.
- High-risk dependency findings were closed: `python-jose`/vulnerable Python packages were
  replaced or upgraded, and vulnerable `xlsx` was removed in favor of formula-safe UTF-8
  CSV export.
- GitHub accepted the source commits as fast-forwards. No Actions run or commit status is
  visible for the new HEAD, so **no new GitHub Actions PASS is claimed**.
- Microsoft OAuth, Google Maps and optional AI integrations remain `EXTERNAL_GATE`; they
  are fail-closed and do not block the independent PostgreSQL data model.
- This is technical readiness evidence, not a legal certification. Production admission
  still requires the approved operational/data-admission process and owner-supplied lawful
  data; no production or real customer data was touched.
- `CODEX_FINAL_CLOSURE_READY_FOR_DATA_ADMISSION=YES` and `REAL_DATA_WRITES=0`.

Detailed evidence: `docs/operations/evidence/CODEX_FINAL_CLOSURE_20260825.md`.

## Real-data admission hardening checkpoint — 2026-08-24

- Canonical branch: `hrb-phase3-orchestration`.
- Session opening SHA: `275c14b17df0680144004b4d69f6725c158af7f7`.
- Security/isolation repair SHA: `07bc0bbf2d4367a685d5f8cd7cc425da3f216aab`.
- Local typecheck, production build, 478 Node tests, 123 Python tests, Ruff, Bandit,
  `pip-audit`, and tracked-secret scans passed.
- The full PostgreSQL regression, backup/restore, and live SHA gate remain pending a
  completed HRB705 deploy receipt; the public root and critical routes returned 502 while
  the recovery was requested.
- Microsoft OAuth E2E and Google Maps E2E remain external-configuration blocked. Tenant
  isolation has new database tests but is not marked PASS until the full PostgreSQL/live
  suite completes.
- The requested landlord/renter model is not the platform-owner/SaaS-tenant model already
  present. It is classified `MISSING_REQUIRED_DOMAIN`; no speculative real-estate schema
  and no real data were added.
- `REAL_DATA_ADMISSION=CLOSED` and `REAL_DATA_WRITES=0`.

Detailed evidence: `docs/operations/evidence/REAL_DATA_ADMISSION_GATE_20260824.md`.

## Ingestion Core — local sector gate evidence — 2026-08-19

**الفرع المستهدف:** `hrb-phase3-orchestration`. تم بناء Ingestion Core موحد فوق النواة القائمة، وليس ثلاث آليات منفصلة. لا توجد بيانات أو اعتمادات عميل في الشجرة أو الاختبارات؛ يثبت SHA النهائي من سجل Git بعد تثبيت التغيير.

| البوابة | الحالة | الدليل |
|---|---|---|
| جداول intake وmapping وaudit وreconciliation وrollback | PASS محليًا | `drizzle/0026_ingestion_core_staging.sql` |
| كيانات اللوجستيات ومدفوعات السوبرماركت الناقصة | PASS محليًا | `drizzle/0027_sector_intake_completeness.sql` |
| عزل المستأجر وidempotency وcheckpoint/human approval | PASS محليًا | `server/routers/ingestionCore.ts` واختبارات DB الحية |
| Cutover اصطناعي | PASS | 25,000 سجل: staging → dry-run → approval → reconciliation → rollback |
| الانحدار الكامل | PASS | 473/473 على 57 ملفًا، مع قاعدة PostgreSQL اختبارية |
| نشر SHA على `hrb.it.com` | غير منفذ | لا يُدّعى SHA parity حي قبل نشر كنسي منفصل |

التفاصيل التنفيذية والحدود المقصودة في: `docs/operations/INGESTION_CORE_GATE_EVIDENCE_20260819.md`.

## Canonical unification — wiring repair and full gate pass — 2026-08-14

**SHA: `edf64c7c339c8935f02859006510abdf2f55b9cd`** on `hrb-phase3-orchestration`
(fast-forward `d64cc399..431a188c..edf64c7c`, 386 commits, no force, nothing lost —
verified before pushing: `git rev-list --count HEAD..origin/hrb-phase3-orchestration` = 0).
`git status --porcelain` is empty, so GitHub holds exactly the tree that was tested.

### Gates
- `pnpm check`: client 0 errors, server 0 errors (session opened at 257)
- `pnpm test`: **406/406 passing, 37/37 files** (session opened at 366/412, 8 files failing)
- `pnpm build`: PASS (dist/index.js 558.6kb)
- `pnpm start` production: RUNNING, verified by HTTP, not by inference
- PostgreSQL: **89 tables** applied (session opened at 31)

### The central finding: the platform was built and unwired
Database, routers and pages all existed. The links between them addressed routes that
were never implemented. **Eleven dead sidebar links**, including five to اللوجستيات (the
owner's first priority) and one to قطع الغيار (second priority, page built and
registered). The sidebar was written against a `/sectors/*` scheme; the router used
`logistics/*`, `inventory/*`, `hr/*`, `accounting/*`. Both halves were correct and
disconnected.

This is why completion could be reported truthfully while the owner saw nothing.

`/dashboard` had no route — the dashboard lived only at the index route while the sidebar
linked to `/dashboard` twice. `/privacy` had no route at all: `consent_events`, the four
consent procedures and PrivacyCenter.tsx were all built, and no address reached any of
them. Withdrawing consent is a statutory right under PDPL and now resolves publicly,
ahead of the session gate.

### Sovereign independence (PDPL / SDAIA)
- `server/_core/map.ts`: development-platform proxy + its key → `maps.googleapis.com` with `GOOGLE_MAPS_SERVER_API_KEY`
- `server/storage.ts`: presigned by the platform's key → Saudi-region S3 under HRB keys

Both fail loudly and name the missing variable. **Maps and file upload are inoperative
until the owner supplies:** `GOOGLE_MAPS_SERVER_API_KEY`, `HRB_S3_ENDPOINT`,
`HRB_S3_BUCKET`, `HRB_S3_REGION`, `HRB_S3_ACCESS_KEY_ID`, `HRB_S3_SECRET_ACCESS_KEY`.
A visibly disabled feature is more honest than one that appears to work while moving
driver location data out of the Kingdom.

### Seven P0 defects closed
DEMO_USERS with plaintext passwords and `permissions:["*"]`; an unsigned base64 token
granting `role:"admin"`; `assertEnterpriseAccess` granting everything on DB loss; SQL
injection at seven sites in accounting.ts with a hardcoded `tenant_id='default'`; fourteen
`publicProcedure` routes over personal data (drivers, customers, unauthenticated); modules.ts
refusing every request through two numeric checks on a string key; and `modules.current`
returning `permissions:["*"]` plus `role:"admin"` plus all fourteen modules when the
database was unreachable — making a DB outage a privilege-escalation path.

### Recovered, not rebuilt
- `systemRouter.ts` — nine procedures. 3,201 bytes on `integration/hrb-unified-production-candidate` against 709 on main: a merge dropped 78% of the file.
- `normalizePermissions` — present on three branches, missing from main. Expands `*` to today's known modules and does not survive into the result, so a module added tomorrow is not granted to yesterday's wildcard.
- Matching engines (matcher/reputation/geo/pricing/visibility + tests) — written, tested, never registered.

`rbac.ts` was NOT wholesale replaced: the local copy is newer (has `recordAuditEvent`, 22
explicit modules, mobile routes). Only the missing function was taken. Wholesale copying
would have discarded work in the name of recovery.

### Eight tests were certifying a weaker guarantee than the code enforces
A numeric tenant key that does not exist in a `varchar(64)` column; `protectedProcedure`
where `enterpriseProcedure` is applied; a wildcard grant that creeps to future modules; an
8-character HS256 signing secret; a retired column name; a retired router library; a
per-route guard pattern that silently exposes any route added without its wrapper; and a
blocklist that had begun forbidding the only correct link to the fleet screen. In every
case the test was corrected and the guarantee left intact.

### Not complete — stated plainly
- **Microsoft OAuth**: `OAUTH_SERVER_URL` unset, so it will not work. Owner has declared it non-priority. Password login for the owner is available.
- **GitHub Actions**: `gh run list` returns HTTP 403 (token lacks Actions read). No CI success is claimed; the evidence here is from an actual production run.
- **`locations.ts`**: MISSING-DEFERRED. Every available copy is MySQL-era (`result[0].insertId`), no `locations` table is deployed, no client calls it. To be written against PostgreSQL when the grocery sector needs it.
- **134 `as any` casts** (54 client, 80 server; 45 in `sourceStore.ts`). Removed from `auth.test.ts` only. An error count is a measure of visibility, not of completeness.
- **Business tables are empty** — the dashboard shows honest zeros, not fabricated figures.
- **hrb.it.com** was not verified in this session.

### Draft PR #7
head `hrb-phase3-orchestration` @ `edf64c7c` — matches. base `main`, **unmerged**, still draft.

---


## Canonical production deployment — 2026-08-11T13:02:20Z

- Owner-approved n8n execution: `23806` through canonical workflow `cbTlesFIBQVsClM5`.
- Verified source SHA: `9c98bb6262e020d93df5a47013283ce9f96d2813` from `hrb-phase3-orchestration`.
- Frozen install PASS; TypeScript PASS; focused auth/privacy/Microsoft/Maps tests 20/20 PASS; PostgreSQL contract tests PASS; PostgreSQL-only detector PASS; production build PASS.
- HRB705 result: PostgreSQL READY; `hrb-platform` ACTIVE; `hrb-frontend` ACTIVE; public HTTP 200; critical routes PASS; public bundle parity PASS; deployed SHA matched GitHub.
- Microsoft start returned HTTP 503 as the intentional fail-closed state while exact external Microsoft configuration remains unavailable.
- Rollback guard was armed and not needed.
- Canonical receipt: https://github.com/halavhrb-core/hrb-engine/pull/7#issuecomment-5253524231
- The active execution command contained no explicit migration invocation, so no migration run is claimed for this deployment; the deployed commit introduced no canonical production schema change.

## Cross-agent continuity checkpoint — 2026-08-11

- Owner-supplied HRB705 screenshots and the connected n8n audit are normalized in `docs/operations/checkpoints/2026-08-11-api-routing-n8n-continuity.md`.
- Historical incident: API proxy routes were moved from obsolete port 8001 (404) to canonical backend port 3101; protected tRPC then returned 401, proving correct protected routing.
- Historical release `1e97d733991c0195a3ef9b9aacaab56d29d92c4c` and detached checkout are superseded by the newer verified deployment `63aa6992bc02821e015cc2f4dc038f93493b999a` already recorded below.
- The photographed final parity command failed with Bash syntax errors and is not deployment proof.
- n8n inventory continuity: 31 workflows, 7 published after cleanup, 162 nodes, 16 credential records; OpenAI/DeepSeek/Claude wired, Codex disabled, Gemini uncredentialed; execution-history/test-pin tooling unavailable, so performance and generation E2E remain unproven.
- All executors must resume by ledger idempotency key and distinguish saved, published, and execution-verified n8n state. Do not repeat diagnosis from scratch.

Updated: 2026-08-11T08:30:00Z
Repository: `halavhrb-core/hrb-engine`
Branch: `hrb-phase3-orchestration`
Platform: `https://hrb.it.com`
Server: `HRB705`
Database: PostgreSQL
Draft PR: `#7` — open, unmerged

## Microsoft + Google Maps malformed-input hardening — 2026-08-11

- Runtime-linking root cause is now precise: the staged Microsoft Application (client) ID was present but malformed (not a UUID), and the staged Google Maps browser key was present but malformed (not a valid `AIza...` browser key). Neither stored value contained a recoverable valid candidate; guessing remains prohibited.
- Canonical hardening chain: `8295272813123ff1f5a28af37082735c9ddbcce2`, `2b1f22d82a13903afe0f1d9afd39ff9206221105`, `8545b732cc36f5934269b8bfe0a6b2fd003ba797`, `645dd40995cfa4c69ff09ed00195176dae402357`, `fa1a9a961e77f177273d6c9873f908eb472716cd`, checkpoint `63aa6992bc02821e015cc2f4dc038f93493b999a`.
- Google Maps now rejects malformed browser configuration before constructing a Google script URL and reports a safe configuration-specific message. Microsoft readiness now reports sanitized blocker reasons without echoing IDs or secrets.
- HRB705 gates for the hardening chain: frozen install PASS; TypeScript PASS; focused Microsoft/Maps/auth/privacy tests PASS; PostgreSQL contract detector tests PASS; PostgreSQL-only contract PASS; production build PASS.
- Repository-wide `pnpm test` additionally reaches legacy BND-30→45 tests that require an isolated database fixture and stops with `DB unavailable`; production PostgreSQL was intentionally not injected because tests such as `dlq.seed` can write data. This remains a test-fixture item, not a Microsoft/Maps regression.
- Production deployment of `63aa6992bc02821e015cc2f4dc038f93493b999a` was verified: PostgreSQL READY; backend/frontend ACTIVE; public HTTP 200; critical routes PASS; public bundle parity PASS; rollback guard armed and not needed.
- Microsoft start remains HTTP 503 intentionally while the exact existing Application (client) ID is not supplied. Google browser Maps remains external-input blocked until the exact existing browser API key is supplied. This is `BLOCKED_EXTERNAL_INPUT`, not E2E complete.
- Canonical n8n deploy workflow `cbTlesFIBQVsClM5` now has active rollback protection plus Microsoft/Maps and PostgreSQL gates.

## Isolated financial accounting API and n8n verification candidate 2026-08-09

- This section supersedes the earlier read-only financial runtime scope summary below.
- Code evidence: `23035c953ec8393839d477c951d8ed58998c2ce2` — 25 tracked files changed, including nine new files; no canonical HRB runtime import or production financial wiring was added.
- API candidate: scoped accounts, trial balance, general ledger, journal draft, submit, independent approve/reject, and finance-manager posting.
- Authentication fails closed without an Ed25519 public verification key. Verified claims bind issuer, audience, tenant, legal entity, branch scope, actor, session, token ID, issue time, expiry, and a five-minute maximum lifetime.
- PostgreSQL remains authoritative: transaction-local RLS context, active actor scope, per-command role checks, draft-insert authorization trigger, journal lifecycle triggers, atomic audit, actor-scoped idempotency receipts, and parameterized SQL.
- Request controls: exact JSON media type, 64 KiB body ceiling, 1,000-line journal ceiling, bigint minor units, duplicate-query rejection, and a 366-day report ceiling.
- Tracked n8n evidence: an inactive manual-only staging verification workflow with no webhook, credential node, write command, or production target. Live import/execution is not claimed because the n8n browser session requires owner sign-in and execution-read tooling is unavailable.
- Local gates: TypeScript, architecture, governance, database, supply-chain, YAML/JSON parsing, and 84/84 tests PASS; stress PASS with 25,000 iterations per engine and 600,000 lease lines; dependency audit reports 0 vulnerabilities.
- Deterministic release package: 128 files; repeated SHA-256 `cc57cd5e573d7dfa30952178c07c885cdf00b406d7d209991883424b293a32bd` using source commit `2f0774bf34e653fdca3a2152f20a639734ea771a` for local determinism. CI must regenerate against the exact published code SHA.
- Remote PostgreSQL 15.1/16/17 recovery, image build, isolated staging smoke, and live n8n receipt remain `VERIFYING`. Financial production, customer data, ZATCA, bank connections, and secret rotation remain prohibited.

## Incident 2026-08-09 — public landing auto-redirect to disabled Microsoft OAuth

- User evidence: the public landing page rendered normally, then within roughly three seconds switched to raw `{"error":"MICROSOFT_OAUTH_DISABLED"}` without a tap; pressing the platform login button produced the same raw endpoint.
- Root cause: `client/src/main.tsx` globally converted any unauthenticated React Query failure into `startLogin()`, while the public `LandingPage` executed protected `dashboard.stats` in `LiveTicker`; the login button also targeted protected `/hub`.
- Fix chain: `f19ebee5e95d39864788d0a9a4f4402d68632e78` removed global background-error OAuth navigation; `5a5c68ab1d05e9d604a7eeb9d870b380f0b49ef8` removed the protected query from the public landing and routed the login button to `/login`; `c1d6737b05e581cc6e7c10b86e113d58db5e3119` added regression coverage.
- Gates on HRB705: frozen install PASS; TypeScript PASS; PostgreSQL contract PASS; focused auth/Microsoft tests PASS; production build PASS; static redirect assertions PASS.
- Production deployment: `/opt/hrb-engine-releases/hrb-unified-20260809T155224Z-c1d6737b05e5`; deployed SHA `c1d6737b05e581cc6e7c10b86e113d58db5e3119`. Backend/frontend active; local backend/frontend HTTP 200; public `/` HTTP 200; public `/login` HTTP 200; index SHA parity PASS; JavaScript HTTP 200 with correct MIME.
- Microsoft OAuth itself remains disabled (`/api/auth/oauth/microsoft` HTTP 503) and is not claimed as E2E complete. The public page no longer has an automatic code path to that raw endpoint; Microsoft activation remains a separate external-configuration task.

## Incident 2026-08-09 — stable login fallback

- User symptom: the public page rendered briefly and then changed to the in-app 404 after React hydration.
- Live audit proved five consecutive public root responses were HTTP 200 with identical index SHA; JavaScript and CSS were also HTTP 200 with correct MIME types.
- Root cause: the SPA had no registered `/login` route while protected pages sent unauthenticated users directly toward Microsoft OAuth. Server-side SPA fallback therefore returned HTML first, then Wouter rendered `NotFound` after hydration.
- Microsoft was not the completed login path at the time of the incident: `/api/auth/oauth/microsoft` remained HTTP 503 and `MICROSOFT_CLIENT_SECRET` was absent from the live service environment.
- Fix: add a public stable `/login` route, query Microsoft readiness before redirecting, and route unauthenticated protected navigation through `/login?next=...` rather than exposing the raw OAuth failure.
- Code SHA: `8fa2e86d6bccee302318bf564aca33fbe187de39` (includes test update following the intentional auth-flow change).
- Deployment: `/opt/hrb-engine-releases/hrb-unified-20260809T123813Z-8fa2e86d6bcc`.
- Gates: frozen install PASS; TypeScript PASS; PostgreSQL contract PASS; 7 focused auth/privacy/source suites PASS; production build PASS; login build assertions PASS.
- Runtime verification: backend active; frontend active; local backend/frontend HTTP 200; public root HTTP 200; public `/login` HTTP 200; public/local index SHA match; JS/CSS HTTP 200 with correct MIME.
- Microsoft remains `EXTERNAL_INPUT_REQUIRED`; HTTP 503 is expected until the exact Application (client) ID and the remaining external credential/configuration are supplied and verified. Do not claim Microsoft E2E complete.

## Selective integration 2026-08-09 — evidence-backed readiness

- Reviewed the isolated financial branch capability without bulk-merging its unrelated history. The isolated branch explicitly has no common ancestor with the canonical runtime branch, so only the reusable readiness principle was adopted.
- The previous canonical `/admin/readiness` page contained hardcoded sector percentages and fixed integration states; those values were not runtime evidence and could create misleading readiness claims.
- Replaced the hardcoded launch dashboard with the existing owner-only `platformObserver.overview` / `TASK_LEDGER.json` evidence path. The page now shows recorded task progress, blockers, executor, and evidence links and explicitly states that task progress is not production launch approval.
- Added `server/readiness-ui.test.ts` to prevent restoration of hardcoded readiness inventories or unsupported launch claims.
- Implementation chain: `611a8c4a9780e02830ef63edc3237534a13ded45`, `340efdfa449c1fc60433cf9a3424e0b414a2db96`, `f11542015eebf1786755f060602759cccf43a9d0`.
- Deployment: `/opt/hrb-engine-releases/hrb-unified-20260809T124818Z-f11542015eeb`.
- Gates: frozen install PASS; TypeScript PASS; PostgreSQL contract PASS; focused auth/privacy/source/readiness tests PASS; production build PASS; local/public health PASS; asset MIME PASS; public/local index SHA parity PASS.
- At that earlier selective integration point, no financial runtime, database, branch history, production integration, or secret was imported.

## Isolated financial runtime candidate 2026-08-09

- Owner instruction approved completing the isolated financial build with repository, server, and n8n evidence while preserving all production gates.
- The package remains confined to `platform/financial-system`; it is not imported by the canonical HRB server, client, database, or production deployment.
- Authenticated accounting foundation: `23035c953ec8393839d477c951d8ed58998c2ce2`.
- Accounting/report/idempotency and staging-target hardening: `9a08cd762e018a8553353c4b950701e6f00760e4`.
- Database least-privilege continuation: `6fcf42b211ded8f81560a442892e9bfd934fb584` separates migration owner, RLS-bound API, and connect-only Worker credentials; equal credential values fail closed.
- Ed25519 access tokens remain locked by default and bind tenant, entity, branch, actor, session, issuer, audience, token ID, and a maximum five-minute lifetime.
- Accounts, trial balance, general ledger with opening balance, and the controlled journal lifecycle require scoped database roles; writes remain transactional, parameterized, audited, and idempotent.
- The tracked n8n verifier remains inactive, manual-only, credential-free, read-only, and pinned to an explicitly approved staging host; it rejects the financial production host and non-loopback IP literals.
- Local exact-source gates: TypeScript, architecture, governance, database, supply-chain, shell, JSON, and YAML PASS; tests 86/86 PASS; dependency audit 0 vulnerabilities.
- Stress PASS: 25,000 iterations per engine, 600,000 lease lines, and 0 errors.
- Deterministic exact-SHA release for `6fcf42b211ded8f81560a442892e9bfd934fb584`: 129 files; repeated SHA-256 `101928dc4bae7cdbdd7a1738531d30f68e5c4d8155b94dfad4f772c075733064`.
- GitHub currently exposes no Actions workflow run or combined status for `6fcf42b211ded8f81560a442892e9bfd934fb584`. Docker and PostgreSQL executables are unavailable locally, so PostgreSQL 15.1/16/17 recovery and the container staging smoke remain `VERIFYING`.
- n8n owner sign-in/import/manual execution is still required and no live PASS receipt is claimed.
- No financial production deployment, canonical-runtime wiring, ZATCA/bank/government connection, real-data transfer, secret rotation, destructive migration, force push, or merge is authorized or claimed.
## Current operating decision

- Production runtime is healthy and served from the canonical branch.
- Real customer data remains `LOCKED` by the **Legal Data Admission Gate / بوابة القبول النظامي للبيانات الحقيقية**.
- No owner, Manus, agent, client, header, or UI action may bypass the gate.
- ZATCA and banking production integrations are excluded from the first-customer pilot.
- Private owner agents use policy `HRB_SOURCE_BOUND_V1`: source-only by default, public web/model general knowledge denied, and no verified evidence means refusal.

## Verified implementation

### Isolation and admission

- Tenant identity is attached from one active server-side membership; client-supplied/default tenants are rejected.
- Legacy business-data routes are fail-closed until each router becomes tenant-scoped and passes negative cross-tenant tests.
- `legal_data_admissions`, `tenant_registrations`, `tenant_subscriptions`, and `consent_events` were added through non-destructive PostgreSQL migration `0005_legal_data_admission.sql`.
- Admission defaults to `LOCKED` and requires verified organization registration, active entitlement, isolation evidence, privacy/DPA/retention/incident versions, and data-residency review.

### Privacy and consent

- Consent policy version: `HRB-PDPL-2026-08-07-v1`.
- Implemented purposes: external AI processing, voice recording, external transcription, and precise location.
- Consent is per authenticated user, tenant, purpose, and policy version; it is recorded and revocable.
- Owner activation is explicitly not treated as the affected user's consent.
- Sensitive identifiers, Saudi mobile numbers, emails, precise coordinates, and payment-card patterns are blocked from external AI text requests.

### Voice and files

- Voice and file paths use tenant-prefixed HRB-owned S3-compatible storage.
- Presigned URLs, 16 MB limit, type/size verification, AES-256 server-side encryption, and HTTPS/endpoint checks are implemented.
- Manus/Forge storage is prohibited for these production paths.
- Voice upload requires recording consent and admitted tenant status; external transcription requires a separate recorded consent and environment gate.

### Google Maps

- Browser map loads directly from Google Maps JavaScript API using `VITE_GOOGLE_MAPS_BROWSER_KEY` and optional `VITE_GOOGLE_MAPS_MAP_ID`.
- No automatic device-geolocation request is performed.
- Server Maps adapter is endpoint-whitelisted and gated by `HRB_GOOGLE_MAPS_SERVER_ENABLED` with a separate `GOOGLE_MAPS_SERVER_API_KEY`.
- CSP and Permissions Policy permit approved Google map resources while keeping camera disabled and location/microphone origin-scoped.
- Stable markers and geofences are implemented.
- External configuration remains required: billing, approved Maps APIs, restricted browser/server keys, quotas, budgets, alerts, and environment values.

### Private source-bound owner agents

- Registry contains eight owner-only specialist agents: platform maintenance, accounting, Saudi compliance/privacy, logistics/fleet, spare parts/inventory, integrations/connectors, market/price research, and customer onboarding/subscriptions.
- Five mandatory gates are defined: G1 ingestion/identity, G2 freshness, G3 authority, G4 consistency/provenance, and G5 purpose fit.
- Deterministic baseline reads only registered HRB sources, computes SHA-256 evidence, returns source excerpts, and refuses unsupported requests with `REFUSED_NO_VERIFIED_SOURCE`.
- Baseline restrictions are `external_web=DENY`, `external_knowledge=DENY`, and `model_synthesis=NOT_USED`.
- Tasks 1-4 and Manus implementation tasks 7-10 are implemented. Claude ontology/red-team review tasks 5-6 remain independent review work.
- PostgreSQL source registry/version/gate/audit store, refresh pipeline, owner source manager, and source-grounded agent runtime are present.
- Owner agent console route `/admin/agents` provides explicit agent selection or automatic routing, shows each agent's purpose, and displays evidence/refusal status.
- Platform admin can use canonical file sources without an attached tenant. Tenant PostgreSQL sources are added only when the authenticated session already carries a server-verified tenant membership.

### AI provider and orchestration control plane

- n8n workflow `BioPezOcHGJVfapm` (`HRB — Unified AI Task Router — OpenAI DeepSeek Claude + Codex/Gemini Ready`) is active as an **internal same-owner subworkflow**.
- Its public webhook entry is disabled; `callerPolicy=workflowsFromSameOwner` prevents exposing an unauthenticated provider gateway.
- OpenAI is wired using the existing usable n8n-managed OpenAI credential and `gpt-5-mini` profile.
- DeepSeek is wired using the existing DeepSeek credential and `deepseek-reasoner` profile.
- Anthropic Claude is wired using the existing Anthropic credential; credential-backed model discovery succeeded and the workflow contains Claude review nodes.
- Codex nodes are present but disabled because the currently usable OpenAI credential does not expose a Codex model through n8n model discovery. Stored alternative OpenAI credentials tested during this task returned authentication failure and are not used.
- Gemini remains a prepared provider slot only; no Gemini credential is currently present in n8n.
- The expanded three-provider generation smoke is still `VERIFYING`: n8n execution-read/search operations currently return tool-not-found and no new final PR smoke receipt was observed yet. Do not claim Claude generation E2E from the platform until a final receipt is captured.
- n8n is the orchestration layer, not a language model. ChatGPT product access is not treated as an API credential; HRB uses OpenAI API-compatible provider access when available.

### Customer and owner screens

- Customer subscription route: `/subscription`.
- Default trial policy: 90 days after official organization verification; full-platform trial, no automatic charge or renewal; paid subscription required after expiry.
- Privacy and consent route: `/privacy`.
- Owner route: `/admin/platform`, visible only to authenticated `admin` role.
- Owner capability matrix: `/admin/capabilities`.
- Owner source manager: `/admin/sources`.
- Owner selectable agent console: `/admin/agents`.

### Architecture baselines

- `docs/architecture/HRB_INTELLIGENCE_LAYER.md` defines the Canonical Data Model, Knowledge Graph, Event Bus, Integration Hub, agent runtime, feature flags, Capability Matrix, analytics, marketplace, and extension layers.
- `docs/integrations/ACCOUNTING_INTEGRATION_CONTRACT.md` defines protected read-only-first integration for customer accounting/ERP systems, including Al-Shamel as a candidate only after official specifications and permissions.
- `docs/compliance/SAUDI_REAL_DATA_GO_LIVE_GATE.md` defines the permanent Saudi real-data release invariant.
- `docs/operations/PRIVATE_SOURCE_AGENTS_PLAN.md` defines the 4/2/4 agent rollout and source-only answer contract.

## Latest verified gates

- Source-ingestion/runtime implementation SHA: `c27f4149f9af496c58199f5feafe60643b46cffe`.
- Selectable owner agent console SHA: `c58b66dbd443408ad4b5c0abae7af3bad917d1df`.
- Canonical HRB705 deployment for `c58b66dbd443408ad4b5c0abae7af3bad917d1df`: PASS, exit code 0, `VERIFIED_AT=2026-08-07T03:25:39+00:00`.
- The canonical deployment gate runs TypeScript check, focused privacy/auth tests, production build, applicable migrations, atomic switch and public health verification before reporting success.
- Source-bound test suite at the TASKS 7-10 implementation point: 11/11 PASS.
- Migration `0005_legal_data_admission.sql`: applied successfully and idempotently on HRB705.

## Remaining P0/P1 work

### P0 before real customer data

1. Create and verify the official Barq Ghaith tenant registration and owner/admin account.
2. Tenant-scope every business router and remove it from the permanent lock list only after cross-tenant denial tests pass.
3. Publish approved privacy notice, DPA, retention/deletion policy, incident response, processor register, and data-residency/cross-border assessment.
4. Configure HRB-owned production object storage and run upload/download/delete/restore tests.
5. Configure project-owned production OpenAI/DeepSeek/Claude credentials as applicable and run tenant-scoped AI/voice E2E; do not rely on a managed test credential for customer production traffic.
6. Configure restricted Google browser/server keys and run map/location E2E without collecting location before consent/lawful basis.
7. Complete official organization onboarding/login, role invitation, trial activation/expiry, and subscription suspension E2E.
8. Complete backup/restore, load, mobile, audit, incident, consent-revocation, rollback, and deployed-SHA parity evidence.

### P1 source-bound private agents

- Claude tasks 5-6: ontology/source-authority/conflict audit and hallucination/compliance red-team matrix.
- Capture final generation E2E evidence for the expanded OpenAI + DeepSeek + Claude internal n8n route.
- Add authenticated platform-to-orchestrator invocation only when an approved server-to-n8n credential/channel is available; keep the unauthenticated webhook disabled.
- Activate Gemini only after a Google Gemini credential is added securely.
- Activate Codex only after the selected OpenAI API project exposes a currently supported Codex model; do not use the disabled stale model slot as evidence.

### P1 after protected pilot admission

- Read-only accounting/ERP connector discovery and canonical mapping for Barq Ghaith's existing systems.
- Reconciliation before any bidirectional write.
- Canonical data model implementation, knowledge graph, event bus, feature flags, plugin SDK, marketplaces, workflow store, and governed analytics.

## Known platform blockers

- Google Maps keys/billing/API restrictions require Google Cloud account access.
- Production AI, voice transcription, and object storage require project-owned production secrets/configuration; secret rotation or activation requires the applicable external-account action and approval.
- Official Barq Ghaith registration facts, authorized administrator, commercial-registration verification evidence, retention decisions, processor contracts, and existing accounting-system specifications must come from the organization or approved provider records.
- Gemini credential is not present in the current n8n credential store.
- Current usable n8n OpenAI credential exposes general OpenAI models but no Codex model in model discovery; alternative stored OpenAI credentials tested in this task returned authentication failure.
- n8n execution-read/search connector operations currently return tool-not-found, limiting direct retrieval of the latest provider smoke execution result.
- Arbitrary Claude repository coding execution is not connected; Claude is wired as an internal n8n review provider, not as an unrestricted repository executor.
- GitHub Actions startup/billing issue remains separate from the HRB705 canonical deployment gate.

## Prohibited claims

- A UI card or agent name is not evidence of a production-ready service.
- Provider credential presence or model discovery is not proof of customer-chat E2E.
- A local or n8n connector smoke test is not proof of customer-chat E2E.
- Remediation does not erase a historical privacy or security incident.
- No real data may be requested or entered before official organization registration/login and admission status are verified.

## Manus Session 2026-08-07: TASKS 7-10

### TASK 7: Source Ingestion & Version Store
- **Status:** COMPLETED
- **Schema:** `sourceRegistry`, `sourceVersions`, `sourceGateResults`, `sourceAuditLog` in `drizzle/schema.ts`
- **Migration:** `drizzle/0006_source_ingestion_version_store.sql` (idempotent, BEGIN/COMMIT)
- **Router:** `server/routers/sourceStore.ts` — 8 states, G1-G5 gates, tenant isolation
- **PostgreSQL test:** 4 tables created on PostgreSQL 16.14 local

### TASK 8: Owner Agent & Source Manager
- **Status:** COMPLETED
- **UI:** `client/src/pages/admin/SourceManager.tsx` — agents, sources, register, detail tabs
- **Route:** `/admin/sources` (admin-only RBAC)
- **Features:** G1-G5 gate results, version history, audit log, approve/reject/revoke

### TASK 9: Refresh & Verification Pipeline
- **Status:** COMPLETED
- **Router:** `refreshPipelineRouter` — newVersion, expire, quarantine
- **Versioning:** Non-destructive, SUPERSEDED previous, SHA-256 per version
- **Conflict:** REVIEW_REQUIRED on SHA conflict, QUARANTINED on prompt injection

### TASK 10: Source-Grounded Agent Runtime E2E
- **Status:** COMPLETED
- **Router:** `server/routers/sourceAgent.ts` — ask, listAgents, agentHealth
- **Runtime:** deterministic source retrieval + PostgreSQL VERIFIED sources when a server-verified tenant is attached
- **Refusal:** REFUSED_NO_VERIFIED_SOURCE when no evidence
- **Tests:** 11/11 pass at implementation point

### Test Results at TASKS 7-10 implementation point
- **TypeScript:** 0 errors
- **Build:** 267.4kb
- **Tests:** 65/78 pass (13 failed = 13 BLOCKED_CONNECTOR/DB unavailable)
- **Source-bound tests:** 11/11 pass
- **Secret scan:** 0 hardcoded secrets

## Manus Session 2026-08-13: Release consolidation, login reachability, CI startup failure

### Delivered on `hrb-phase3-orchestration`
- **Head:** `7e67b9400c60035762d62634ad3fd5925e93c8c9` (previous `461a787e`)
- **Merge:** 39 commits reconciled; conflicts in `Map.tsx`, `msOAuth.ts`,
  `financial-system-ci.yml` resolved by keeping both capabilities, not by
  discarding a side.
- **Gates:** `pnpm check` exit 0; `pnpm test` **17 suites / 154 tests pass**;
  `pnpm build` exit 0; PostgreSQL-only contract 0 violations; workflow validator
  4/4 can start. Database: PostgreSQL 16.14 with the full 49-table schema.

### Root cause fixed: login was impossible, not merely broken
`msOAuth.getLoginUrl` sat behind an authenticated procedure, so the only caller
that needs it — a visitor with no session — always received UNAUTHORIZED. It is
now `openProcedure`, with a regression test in `server/loginReachability.test.ts`
asserting it stays reachable while other procedures stay protected.

### Test suite made meaningful instead of vacuously green
The admin suite reported "DB unavailable" and passed without asserting anything.
`scripts/provision-test-database.sh` now provisions a real database and **fails
when the schema is short**. Note that `drizzle-kit migrate` alone applies only the
2 journalled migrations (20 tables); the platform requires the unjournalled ones
too, reaching 49 tables including `tenants`, `audit_trail`, `consent_events` and
`source_registry`.

### GitHub Actions `startup_failure` — cause identified, patch pending permission
Run 31495431781 was rejected during pre-job evaluation, so no job existed and no
gate could report it. In `financial-system-ci.yml`, job `postgresql-recovery`
declares `services.postgres` without `container:` while a step reads
`${{ job.services.postgres.id }}`, a context populated only for container jobs.

The repair resolves the service container by published port. It is **not yet on
GitHub**: this session's GitHub App installation lacks the `workflows` permission
and the push was rejected. The patch is preserved at
`release-evidence/ci-workflow-fix.patch`; apply with `git am` and push from a
credential that holds `workflows`.

A detector shipped in this push prevents recurrence:
`scripts/verify-workflow-startup.mjs` (9 self-tests) rejects the original
definition with `SERVICE_CONTEXT_OUTSIDE_CONTAINER` and accepts the repaired set.

### CI observation not possible from this session
`actions/runs`, `check-runs`, `commits/{sha}/status` and `actions/workflows` all
return `403 Resource not accessible by integration` despite `admin: true`. No
claim is made that CI created jobs.

### Component status verified against running code, not names
| Component | Status | Evidence |
|---|---|---|
| Owner Control Room | PARTIAL | `CommandCenter.tsx` `a3be0808` calls 3 real procedures; read-only, no control action |
| Fault-diagnosis text agent | PARTIAL | `platformObserver.ts` `7982f6e4`, 2 tests pass; inspects repository files, not runtime faults, no model in path |
| Financial advisor | NOT_IMPLEMENTED | no procedure or router |
| Logistics advisor | NOT_IMPLEMENTED | `logisticsAccounting.ts` `73ed8f94` is arithmetic, not advisory |
| Spare-parts agent | NOT_IMPLEMENTED | `spareParts.list` exists but no agent; `spareparts` table holds 0 rows and has **no `tenant_id`**, so isolation is not enforceable |
| Grocery agent | NOT_IMPLEMENTED | label and icon only in `IndustryTemplates.tsx` `80d31fbd` |

### Still open
- Microsoft sign-in end to end: blocked on an invalid client secret.
  `msOAuth.verifyCredential` now determines the exact cause without a user.
- `spareparts` requires a tenant-scoped schema before any sector agent is built.
- Dependabot reports 789 vulnerabilities on the default branch (18 critical).


## UI restoration checkpoint and owner-provision gate — 2026-08-15

**Canonical UI SHA: `4a31a7af7b2edafa91f41f79f2c024ae1c93cfa9`** on `hrb-phase3-orchestration`. GitHub and the local canonical tree matched when this checkpoint was written. The change is a recovery of existing interface parts rather than a second application: it retains `Layout.tsx`, `Dashboard.tsx`, the canonical navigation registry and the established server-backed `modules.current` contract.

| Checkpoint | Evidence | State |
|---|---|---|
| Mobile-first command navigation | `client/src/components/Layout.tsx` now prefers the existing `shipments` navigation item when the logistics module and fleet permission allow it; it falls back to visible canonical navigation items for every other tenant | PASS |
| Owner command centre | `client/src/pages/Dashboard.tsx` now uses a mobile-safe operating hero and only server-derived tenant, module and permission counts; the prior hardcoded claim that no pending tasks existed was removed | PASS |
| Source correctness | `pnpm check` | PASS |
| Production build | `pnpm build` | PASS |
| Preview bundle parity | Preview and `dist/public/index.html` both reference `index-Dt9Xq739.js` | PASS |
| Public preview | `https://3101-ieyudzzj8u0v4q868ur56-941074de.sg1.manus.computer` | AVAILABLE |

The actual owner-provision production gate is still **UNVERIFIED**, not failed and not passed. Direct n8n execution history for workflow `JFn3KzHbt6elsv0y` showed no execution newer than `27094`; that historical execution successfully deployed `5260634074e2bf371048d7e75097644037cd48b1` but its former owner-provision node exited before any write because `DATABASE_URL` was unbound. The saved workflow node was updated to invoke the canonical, secret-free wrapper from `9f40925f77beab9d718504c6d4f9d31778d74765`; no new manual execution receipt has yet been recorded for the revised node.

No claim is made that `ferad@halavhrb.com`, Microsoft OAuth, Google Maps, the deployed production SHA, or `hrb.it.com` has been verified after this UI checkpoint. The temporary local preview demonstrated the login UI and its explicit failure modes; it did not establish an end-to-end owner session because the available local credential did not match the existing test database credential, and no database write or password reset was performed.


### P0 administrative execution-path diagnostic — 2026-08-15

A direct n8n administration check established the exact remaining boundary. The public API key can read workflow `JFn3KzHbt6elsv0y`, update its saved node definition, and read execution history. It cannot create a manual execution: the documented-style `/api/v1/workflows/{id}/run` and `/execute` paths advertise no runnable method, while the internal manual endpoint `POST /rest/workflows/JFn3KzHbt6elsv0y/run` advertises POST but returns `401 Unauthorized` when supplied the API key. That internal endpoint requires an authenticated interactive n8n session, not an API token.

This is a platform access boundary, not a new defect in HRB code, the corrected provision wrapper, the SSH credential, or the production database. The latest execution evidence remains `27094`; it predates the corrected node and its provision step exited at `DATABASE_URL: unbound variable`. Consequently, P0 is **BLOCKED** pending a privileged manual-execution session or a platform capability that can mint one; no workflow, credential, secret, server, or production data was changed during this diagnostic.


## تدقيق الأعمال المستقلة عن P0 — 2026-08-16

**النطاق:** بقي تجهيز مالك المنصة `ferad@halavhrb.com` عبر تدفق n8n `JFn3KzHbt6elsv0y` حاجزاً إدارياً مستقلاً. لم يُشغّل نشر إنتاجي، ولم تُغيّر أسرار أو قاعدة بيانات الإنتاج.

| المجال | ما تم التحقق منه أو إصلاحه | الدليل |
|---|---|---|
| Microsoft OAuth | واجهة الإدارة تستدعي الآن فحص الاعتماد الموجود على الخادم فقط؛ لا تقبل أو تعرض Client Secret. | `8b1b7d53`; اختبارات Microsoft/Maps/Privacy: 41/41 PASS في الفحص المركز. |
| Google Maps | بقي الفصل بين مفتاح الخادم ومفتاح المتصفح والفشل الصريح عند غياب الإعداد. لا يثبت ذلك وجود مفتاح حي أو فوترة Google. | `server/_core/map.ts`; اختبارات Maps/Privacy PASS. |
| AI Governance | أزيل مسار واجهة قطاع AI الذي كان يستدعي `aiOrchestrator` غير المعزول؛ أزيل التخزين المحلي للمفاتيح والاختبار من المتصفح، وصارت الإعدادات تدل على صفحة مزودي AI المقيدة بالمستأجر. | `829b235b`; حارس القبول يبقي `aiOrchestrator.` مغلقاً. |
| Sovereign Bridges | استبدلت حالات ENABLED وlatency الثابتة بسجل تهيئة صريح؛ لا تعرض الواجهة صحة اتصال أو انتقال بيانات بلا probe خادمي معزول ومؤرشف. | `03e4b4db`; `sovereign-ui-integrity.test.ts`. |
| ZATCA / Saudi pack | محول ZATCA يفشل مغلقاً، لا يسجل بيانات فاتورة، ولا يدعي UUID أو إرسالاً قبل عميل رسمي موقع وشهادة مهيأة. | `03e4b4db`; `zatca.test.ts` PASS. |
| Universal / retrospective intake | أوقفت الواجهة القديمة عن الكتابة إلى مسارات `/api/v1` غير الموجودة. المسار الحالي صادق: لا يقبل بيانات حتى يوجد عقد استيعاب خادمي معزول وسجل تدقيق. | `03e4b4db`; `sovereign-ui-integrity.test.ts`. |
| Zero-Trust / No Hard Delete | جرد أوامر الحذف لم يجد حذف أعمال مباشر؛ حارس SQL التدميري وحواجز الخصوصية مرّت. | `destructiveSql.test.ts` و`privacy-gates.test.ts` PASS. |
| Owner / source boundary | صار مالك المنصة يتطلب allow-list صريحاً **ودور admin** معاً. وترفض إجابات المصادر استعلامات الأسرار قبل انتقاء المقتطفات. | `d1b908fa`; حارس المالك ومصدر المهام PASS. |

### آخر بوابات محلية

- `pnpm vitest run`: **45 ملفات PASS، 420 اختبارات PASS، 6 ملفات/39 اختباراً SKIPPED** لأنها تتطلب قاعدة اختبار معزولة.
- `pnpm check`: PASS بعد إصلاح توافق TypeScript.
- `pnpm build`: PASS محلياً؛ الحزمة النهائية الناتجة محلياً تشير إلى `index-B809NW3G.js` قبل التزام البناء اللاحق.
- لا تعني أي من هذه البوابات نشرًا أو جاهزية إنتاجية؛ حالة `hrb.it.com` وتجهيز Ferad وMicrosoft/Maps E2E تظل غير مثبتة.

**رأس العمل وقت التوثيق:** `b9f1297eecea81e38cc9d19ab1a6ff228d14d9bd` على `hrb-phase3-orchestration`، مطابق لـGitHub عند الدفع.


## Owner Execution Bridge and embedded AgentConsole — local gate — 2026-08-20

تم استرداد بوابة مالك المنصة و`AgentConsole` القائمين من نفس النسخة الكنسية، ثم تضمين غرفة الوكلاء داخل `/admin/platform` مع **مساحة تنفيذ المالك**. لم يُبن وكيل بديل ولم يُفعّل أي مزود خارجي أو اعتماد حي ضمن هذا العمل.

| البوابة | الحالة | الدليل |
|---|---|---|
| سلطة التنفيذ | PASS محليًا | `platformOwnerProcedure` يفرض قائمة `PLATFORM_OWNER_USER_IDS` الخادمية مع دور `admin` |
| سجل القدرات | PASS محليًا | `server/routers/ownerExecutionBridge.ts` يفرّق بين `CONNECTED` و`AUTH_REQUIRED` و`UNAVAILABLE` ولا يعرض أسرارًا |
| إيصالات التنفيذ | PASS محليًا | migration `0030_owner_execution_bridge.sql` وطلب محلي أنشأ receipt مقيدًا بالمالك |
| الخصوصية | PASS محليًا | الطلبات ذات الجوال/البريد/الإحداثيات الدقيقة تُرفض قبل التخزين أو الإرسال |
| الموافقة | PASS محليًا | طلبات `EXECUTION` تبدأ `AWAITING_APPROVAL`؛ طلبات القراءة وحدها قابلة للإرسال المباشر |
| n8n الخارجي | BLOCKED آمنًا | غياب قناة `HRB_OWNER_EXECUTION_N8N_*` يعيد `N8N_EXECUTION_NOT_READY` ولا ينفذ استدعاءً خارجيًا |
| اختبار جسر التنفيذ | PASS | `3/3` اختبارات PostgreSQL: حصرية المالك، receipt محظور آمنًا، رفض البيانات الحساسة |
| الانحدار والبناء | PASS محليًا | `486/486` اختبارًا على `63/63` ملفًا، `pnpm check` و`pnpm build` |
| الموقع الدائم | غير منشور بعد | يحتاج مسار النشر الكنسي وسعة تنفيذ n8n ثم تحقق SHA/HTTPS حي |

المعاينة المحلية المؤقتة تعرض بوابة المالك، سجل القدرات، إيصالات التنفيذ، وغرفة الوكلاء المضمّنة. لا تتضمن بيانات عميل أو حساب إنتاجي.


## Canonical deploy coverage for Owner Execution Bridge — 2026-08-20

تم تصحيح `scripts/deploy-canonical-safe.sh` ليضم `0029_audit_trail_append_only.sql` و`0030_owner_execution_bridge.sql` ضمن تسلسل migrations نفسه، وليتحقق من وجود جدول `owner_execution_requests` وأعمدته الأساسية وtrigger `audit_trail_append_only_guard` في قاعدة التحقق القابلة للتخلص ثم في القاعدة المستهدفة قبل cutover. يطبع السكربت حالة مفاتيح قناة Owner Execution بصيغة `PRESENT/MISSING` فقط، ولا يطبع أي URL أو token أو قيمة سرية.

هذه تغطية **للمسار الكنسي فقط**. لم تُطبّق migration 0030 على الإنتاج بعد، ولا تُدّعى جاهزية `N8N_OWNER_EXECUTION_CHANNEL` أو نشر حي قبل تنفيذ تدفق النشر الكنسي وصدور دليل SHA/health الفعلي.


## Trust Ledger + Decision Pulse — local zero-trust gate — 2026-08-20

| البوابة | الحالة | الدليل |
|---|---|---|
| migration غير هدمية لدفتر الثقة وبوابات القرار | PASS محليًا | `drizzle/0031_trust_ledger_decision_pulse.sql` |
| دفتر ثقة append-only وسلسلة SHA-256 | PASS محليًا | `server/_core/trustLedger.ts` واختبار PostgreSQL الحي |
| ست بوابات قرار مستقلة واقتراحان للمالك | PASS محليًا | `server/routers/decisionPulse.ts` |
| اعتماد المالك دون تنفيذ تلقائي | PASS محليًا | النتيجة `dispatch=NOT_PERFORMED` في الاختبار |
| عزل وكيل سياق المنشأة | PASS محليًا | `server/tenant-context-agent.db.test.ts`، A لا يرى مصدر B |
| فحص النوع | PASS | `pnpm check` |
| بناء الإنتاج | PASS | `pnpm build` |
| تطبيق migration 0031 والنشر على HRB705 | غير منفذ | يتطلب مسار النشر الكنسي وإثبات SHA parity مستقلًا |

التفاصيل والحدود المقصودة: `docs/operations/DECISION_PULSE_TRUST_LEDGER_GATE_EVIDENCE_20260820.md`.

## Independent approval bridge and sector intake extension — local gate — 2026-08-20

تم توسيع جسر التنفيذ المنفصل بحيث ينشئ اعتماد `Decision Pulse` للقراءة فقط طلب تنفيذ **مرتبطًا** في حالة `AWAITING_APPROVAL`، لكنه لا يرسله. يلزم تأكيد ثان مستقل من المالك عبر `ownerExecution.approveAndDispatch` قبل أن تستطيع القناة الخادمية محاولة الإرسال. إذا لم تكن قناة `HRB_OWNER_EXECUTION_N8N_*` جاهزة، ينتهي الطلب بـ`N8N_EXECUTION_NOT_READY` دون استدعاء خارجي.

كما أضيفت عقود استقبال موحدة لقطاعي التصنيع والزراعة فوق `Ingestion Core` نفسه، وليس عبر آليات قطاعية منفصلة. يغطي الأساس الحالي منتجات التصنيع ودفعات الإنتاج وحقول المزرعة ودورات المحاصيل، مع تسلسل: `stage → dry-run → human approval → apply → reconcile → rollback`. لا توجد بيانات عميل أو اتصال مصدر حي ضمن هذه البوابة.

| البوابة | الحالة | الدليل |
|---|---|---|
| ربط اعتماد القرار بطلب تنفيذ مستقل | PASS محليًا | `0032_decision_execution_independent_approval.sql` واختبار `decision-pulse-trust-ledger.db.test.ts` |
| منع الإرسال قبل الموافقة المستقلة الثانية | PASS محليًا | الطلب المرتبط يبدأ `AWAITING_APPROVAL`؛ اعتماد القرار يعيد `dispatch=NOT_PERFORMED` |
| عقود وجداول التصنيع والزراعة | PASS محليًا | `0033_manufacturing_agriculture_intake_foundation.sql` |
| E2E للتصنيع والزراعة | PASS محليًا | `2/2` في `ingestion-core.manufacturing-agriculture.db.test.ts` |
| حزمة العزل والقرار والجسر والاستقبال | PASS محليًا | `13/13` اختبارًا على 6 ملفات PostgreSQL اختبارية |
| فحص النوع وبناء الإنتاج | PASS محليًا | `pnpm check` و`pnpm build` |
| تطبيق migrations 0032/0033 أو النشر على HRB705 | غير منفذ | يحتاج قناة النشر الكنسية وإثبات SHA/health حي |

واجهة المالك تعرض الآن حالة الربط الفعلية للقطاعات الخمسة من `ingestion.sectorReadiness`. الحالة لا تدّعي اتصال عميل: `NO_CLIENT_BATCH` تعني عدم وجود دفعة عميل، و`VERIFIED_BATCH_PRESENT` لا تظهر إلا عند وجود دفعة مقبولة فعليًا ضمن المستأجر.

## تجربة المستخدم العامة وتجهيز مالك المنصة — 20 أغسطس 2026

- أضيف دليل وكلاء عام داخل صفحة الهبوط، يشرح وكلاء قطع الغيار والسوبرماركت واللوجستيات والتصنيع والمزارع دون طلب بيانات منشأة أو تشغيل مزود خارجي.
- رحلة التسجيل لا تنشئ حسابًا أو OTP صوريًا؛ التجربة العامة متاحة دون بيانات، أما التسجيل فيبقى مقيدًا بقناة هوية متحققة أو بمسار التجهيز المعتمد.
- أصبح الإقرار القانوني في واجهة التسجيل موافقة داخل واجهة المستخدم فقط؛ لا يمنح دورًا أو جلسة أو وصول مالك منصة.
- تم توسيع سكربت تجهيز الإنتاج idempotently لربط معرف `ferad@halavhrb.com` بقائمة `PLATFORM_OWNER_USER_IDS` المحمية بعد التحقق من كونه `admin` وعضو `owner` في مستأجره. لم يُشغّل السكربت على الإنتاج في هذه المرحلة.
- حالة النشر الحي: غير منفذ؛ GitHub Actions مقفل بسبب حالة فوترة الحساب وn8n ما زال مانعًا مستقلاً حتى تتوافر سعة التنفيذ.

## إصلاح بوابات النشر الكنسي — 3 سبتمبر 2026
- أظهر تنفيذ n8n الكنسي `28554` للرأس `316b8a33e84160fcfc1134294f178eb3777d1fee` نجاح `BACKUP` وpreflight وTypeScript والبناء واستعداد PostgreSQL وهجرات المخطط حتى `0059`، لكنه لم يصل إلى إيصال نشر نهائي بسبب توقعات عقود واجهة متقادمة.
- تم تصحيح اختبارات العقود لتفرض الفصل المقصود: مركز مالك المنصة لا يعرض وجهات المستأجر، وكتالوج موصلات مالك المؤسسة لا يكشف إعدادات أجهزة، وPocket POS يحتفظ بحراسة مصدر المسح.
- التحقق المحلي: `pnpm check` PASS؛ بوابات العقود المستهدفة `25/25` PASS؛ المصدر الكامل `706` PASS و`96` DB skips صريحة؛ `pnpm build` PASS.
- لا تغيير في منطق النشر أو الهجرات أو DNS أو الأسرار أو بيانات العملاء. `REAL_DATA_READS=0` و`REAL_DATA_WRITES=0`.
- حالة الرابط الحي تبقى `PENDING_RUNTIME_RECEIPT` حتى يدفع الالتزام ويثبت التنفيذ التالي `DEPLOY_RESULT=PASS` وتطابق SHA والخدمة والصحة العامة.


## Customer workflow release and activity scope — 2026-10-01
Previous release de90812c8424a9e62cb8a26c73217fa90db2b66c is deployed and verified: 922 PostgreSQL tests, CI 36889788994, exact public bundle, both services and health PASS. Removed fake consumption and local-only completion. Current candidate scopes saved activity packages in both modules.current and enterprise API guards, removes generic sector directory, gives owner cards explicit tenant configuration actions, separates active account from data admission, and excludes spare-parts navigation from unrelated activities. Typecheck and 811 non-DB tests PASS; fresh final CI/deployment pending. HTTP root and www now redirect to canonical HTTPS preserving path; camera policy verified live. No customer records or account verification flags changed. Camera selection is enabled locally; server persistence and image analysis remain dependent on Saudi object storage, admission and a configured vision provider. Existing FastAPI image extraction is review_required, not an OCR success.

Follow-up inspection: factory composition had all auxiliary flags enabled, including HR/POS/fleet/delivery. These legacy flags no longer expand saved activity boundaries. Original 1c2d candidate deployment was stopped before production cutover to include this correction; production remains de908 until corrected gates pass. Customer settings and product records were not edited.

Final mobile copy distinguishes account activation from prerequisites for saving data. The full PostgreSQL gate passed 925 tests and failed one stale source contract that required the removed misleading sentence. That contract now checks storage/admission readiness, native camera input and absence of the incorrect activation label. No production cutover occurred on the failed gate. Fresh complete gate remains required for the corrected revision.


## Owner unfinished-service staging — 2026-10-05
33 owner-only development entries added in the existing platform owner screen. Server platformOwnerProcedure denies anonymous users, tenant admins and non-allowlisted identities. No publish/execute API exists; customer catalogs and active payroll are unchanged. Predictive maintenance is first priority. Salary register and dynamic action kernel are reused; preventive maintenance source is preserved in its original branch. This is the staging and access boundary, not delivery of 33 completed capabilities. Typecheck/tests and production receipt pending.

Staging verification: TypeScript PASS; owner authorization 11/11 PASS; regression 865 PASS with 141 database-dependent skips; build PASS. Production deployment pending canonical receipt. Customer data and financial/government connections unchanged.

## Owner maintenance recovery — 2026-10-05
The staging release 128dff6 was deployed with 1010 PostgreSQL tests passing and health/SHA receipts. New candidate recovers preventive maintenance from 1c4e21c4e into ownerMaintenance only, adds migration 0067, legal admission and tenant isolation, concurrent due-order deduplication and an owner workflow panel. Internal operations and unfinished services are separate sections; customers cannot read or execute either. Predictive maintenance, payroll-run completion, dynamic program generation and external AI connectivity remain unfinished. Automatic review denied secret-file credential probing and full-message transmission to an unverified n8n destination; neither change was applied. Current candidate typecheck, DB gate and deployment receipt pending.

Candidate source verification: TypeScript PASS; focused owner access/inventory tests 10/10 PASS. PostgreSQL workflow proof and canonical deployment remain pending.

Regression: 877 non-DB tests passed; two stale migration receipt assertions updated for 0067 and the affected contract suite passed 9/9. 146 DB skips are explicit pending the disposable PostgreSQL gate.


## Agent missions canonical release — 2026-10-06
Deployed e763ab30829a57367d31e529bf1520389a5a9ea1 through the canonical safe deploy. Typecheck/build PASS; 178 test files and 1051 tests PASS without skips using disposable PostgreSQL. Exact public bundle and deployed SHA match; backend/frontend active, public root/login 200 and isolation 401. Backup and receipt: docs/operations/evidence/AGENT_RELEASE_20261006.json. All 15 source audits passed for 29 profiles; this does not prove live model execution. Local n8n health is 200 but inventory has zero workflows/executions, and configured AI webhook returns 404. Cloud connector -32603 continues to block Gemini identity, publication and handoff verification. Microsoft credential and Google server Maps probes remain degraded. Existing dirty /opt/hrb-engine changes were preserved and excluded.

