# HRB Business Smart House

Use Node 24.2+, Git, Bash and the authenticated Google Cloud CLI in the root
of halavhrb-core/hrb-engine. Run npm run test:platforms before release.
Each command selects one platform. An app release never edits DNS or other services.

| UI | Directory | Build | Deploy | Host | Cloud Run |
| --- | --- | --- | --- | --- | --- |
| مَدار الأعمال | apps/business | npm run build:business | npm run deploy:business | hrb.it.com | hrb-engine |
| دِيوان الأعمال | apps/office | npm run build:office | npm run deploy:office | office.hrb.it.com | hrb-office |
| مِيزان | apps/ledger | npm run build:ledger | npm run deploy:ledger | ledger.hrb.it.com | hrb-ledger |
| مَلاذ | apps/smart-house | npm run build:house | npm run deploy:house | house.hrb.it.com | hrb-smart-house |
| صَوتي ستوديو | apps/sawti | npm run build:sawti | npm run deploy:sawti | sawti.hrb.it.com | hrb-sawti |
| حَصاد | apps/farm | npm run build:farm | npm run deploy:farm | farm.hrb.it.com | hrb-farm |

Each product owns its build.mjs and deploy.sh. Each deploy.sh pins the
product and exact service and refuses extra targets. The shared release
helper checks the pair and stages only one selected product. No combined
release archive is allowed. The house subdomain and the house command
are the public aliases of the smart-house directory and service.

## Scope, identity and shared data

Each named build supplies exactly one VITE_HRB_APP_SCOPE. Passing a different
value, an empty string or a second target fails. Direct build.mjs calls must
set the matching scope. For a standalone release, the selected app, sealed HTML,
script, build argument and server must agree. The server refuses foreign hosts
on all UI paths. The Business image takes --build-arg=VITE_HRB_APP_SCOPE=business.
Vite rejects foreign app entries and imports. No request, query parameter or
integration grant selects a frontend. Separate services can run different SHAs.

The engine on hrb.it.com is the sole database and session authority. Keep
server/routers and shared in the engine. AccountingSector and InventorySector
are existing React screens. Do not package those screens in other apps.
Specialist builds do not expose database credentials, n8n tokens, camera
streams or relay configuration. No go2rtc endpoint is created.

An explicit click requests GET /api/trpc/scopeIntegrations.summary from the
engine using its existing cookie. No tenant, scope, payload or bearer token
is accepted. The CORS allowlist limits browser access. A matching Origin alone
does not grant access. The procedure enforces the existing session, membership,
module permissions, legal admission, an active subscription or valid trial,
and both per-tenant grants in the same database snapshot. Counts are optional,
cleared when hidden, expired after one minute and never written to a draft.

The shared integrationGrant helper accepts all 30 ordered pairs. Only a
reviewed, server-defined query can expose a result. Six directions are implemented. All other pairs remain unavailable.

| Source | Recipient | Data allowed |
| --- | --- | --- |
| business | office | Count of the current user’s own ready email and marketing drafts |
| business | ledger | Count of sent or overdue unpaid invoices for invoiced or closed shipments |
| farm | ledger | Count of active fields in this tenant |
| ledger | farm | Count of approved posted entries referencing farm:<field ID> in this tenant |
| house | sawti | Count of the signed-in user's consented and purpose-tagged recordings |
| sawti | house | Count of matching completed transcripts with the required consents |

For Office, verify migration 0060 and an authorized source of prepared
campaigns first. The query accepts only PREPARE + READY records for the user
and tenant, with the external-effect approval policy and no pending approval.
It does not enable an action producer, dispatch, spend or render draft content.
The modules are office_services and ai_services. Required permissions include
crm, ai_services and ai_services_prepare. For shipment invoices, require
accounting and logistics with accounting and fleet permissions. Invoices must
have no paid timestamp and reference a shipment in the same tenant. No names,
amounts, attachments, invoice numbers or record IDs leave the engine.

The two Ledger directions have independent permissions and grants. The
engine combines eligible projections with UNION ALL, each with its own
export/import grant, membership and verified-organization check in the same
statement. The browser accepts only unique keys compiled for its scope.
No results means no visible indicator, never an inferred count of zero.

Review catalog.sql before registering missing service definitions. It makes
no tenant grants. The subscription authority must separately enable both
integration.farm.ledger.export and integration.farm.ledger.import for the same
tenant for the first direction, for example. A reverse flow has different
keys. Disabling either grant blocks the next request. Missing permissions,
consent, tags or a matching reviewed query never fall back to broader data.
Audio requires a matching storage owner and media record with entity_type
house, entity_id equal to the recording ID and purpose sawti. No files are
transferred. No data is sent from local drafts to the database by this feature.

Run npm run test:platforms with Node 24 and pnpm exec vitest run
server/routers/scopeIntegrations.test.ts with the locked dependencies.
Check the Business engine first. Verify each app's scope marker and host after
promotion and use a consented test tenant before reporting a live integration.

## Single sign-on for the six browser apps

Only hrb-engine issues and verifies the existing host-only session. The five
specialist hosts expose /login as a redirect to https://hrb.it.com/login?app=
with their own fixed key. The callback resumes a five-minute, tab-local intent
only on the known authentication landing paths. No arbitrary return URL or
identity claim is accepted. A successful provider redirect alone cannot open
the app. Microsoft requires its previously provisioned identity. A matching
email is insufficient. Unlinked Apple identities cannot replace a provider.
Use the verified Google flow or a separately authorized provisioning procedure
for account linking. Never silently transfer another user's membership.

The browser sends a credentialed GET to /api/trpc/scopeSession.current at the
engine. The engine derives the user, tenant and role from its own session and
one active membership. Suspensions, ambiguous memberships and mismatches fail
closed. The selected app must be enabled and permitted for this account.
Sawti uses the existing legal admission and voice flag. Session probes do
not create accounts or refresh the last sign-in time. An opaque comparison
value is kept in memory for this user, tenant and app. It cannot grant access.
The integration read checks scope permissions again and derives its result
from the existing PostgreSQL records. Local drafts are never an integration
source. The standalone offline Sawti operator build remains local.

The specialist UI is held in a template until the server validates the session.
The app rechecks on return to the tab and every minute while in use. An account
change discards the previous workspace. Logout uses /api/auth/logout on the
engine and clears the browser's canonical, legacy and refresh cookies. It ends
the current browser session. It does not sign out every device or provider.

Test the new builds separately using their build commands, then run
node deploy/platforms/session.browser.mjs with the project Playwright Chromium.
This test intercepts network traffic and cannot attest to a live sign-in.
Also run the scopeSession, scopeIntegrations, microsoftBinding, specialistLogin
and businessSession Vitest tests. Before directing traffic to any specialist
release, verify the engine first. Each independent release probes the exact
credential-free 401 response and logout preflight without signing a user out.
The independent provider-check.mjs also requires the scoped central login page
and at least one configured local method or a validated initial OAuth redirect.
It follows no redirects, sends no OTP and cannot prove a successful sign-in.
Confirm a real login, return path and permitted data read on a designated account
before declaring the release ready. Do not turn on a tenant grant to pass a test.

## Business

Install the locked pnpm dependencies first. build:business runs the Vite entry.
The production Docker build uses the existing HRB705 source allowlist, including
the Business entry and excluding the five other app directories. The release
command first verifies the live site against the canonical branch. If aligned,
it exits without changing traffic. If a release is needed, use the existing Doha
builder to prepare a tagged revision without traffic. Set HRB_BUSINESS_REVISION
to its exact Cloud Run revision and run deploy:business from the canonical HEAD.
The command gates promotion on SHA, database readiness, health and the public
page. An unsuccessful post-promotion verification restores the prior revision.
Never use the legacy Dammam submission mode for the Doha environment.

## Five independent frontends

For each release use a clean, reviewed commit. Only committed inputs enter
the release. The build creates a fresh upload directory with a new Dockerfile,
a static HTTP server, a Cloud Build config and that product's allowlisted files.
Small allowlisted files travel inline in the build request. The builder never
needs access to the source bucket. The image is built in me-central1, pushed to the existing hrb repository and
selected by digest. Each static service holds no engine credentials or database
connection. The browser requires an authorized session on the central host.
The service identity is <service>-web@halavhrb.iam.gserviceaccount.com
without project roles. Ingress uses the existing external managed load balancer.
A first deployment starts behind that ingress. Later updates probe /healthz
and restore the previous revision on failure. Check the reported sha against
the release commit for that service independently of the Business SHA.

Office uses the pinned directory from hrb-office-services to prepare drafts.
The n8n brief is a local JSON export and invoices are drafts. Ledger keeps
entries in page memory until exported. House derives review options
from Smart Edge source kinds. It cannot arm or control devices. Sawti processes
audio in the browser and supports manual transcription. For optional offline isolation put the pinned isolate.py
next to the downloaded launcher and install NumPy. Set HRB_AUDIO_ISOLATE to the
approved local engine for the test:audio and build:local scripts in apps/sawti.
The private engine never belongs in the public image.

Farms uses the approved farm interface and validates the contract from
platforms/farm/platform.json. Fields, seasons, crops, irrigation alerts and
harvest weights can be exported to a local file and reloaded manually.
There is no remote pump control or authenticated cloud storage in this build.

## One-time routing

Existing project halavhrb, global IP 35.227.222.78 and zone hrb-it-com.
Each satellite uses a serverless NEG in me-central1 named <service>-neg
and a global HTTP backend named <service>-backend with EXTERNAL_MANAGED.
Keep apex, www and hrb-platforms-dns certificate entries unchanged. Farm
uses hrb-farm-cert, hrb-farm-dns and hrb-farm-entry in hrb-web-map.
Keep DNS authorization CNAME records for renewal.

Use routing.ps1 -SelfTest offline. No switches validates the migration
from the four installed hosts. -ApplyMaps appends Farm and retargets
the existing House rule with the original map fingerprint. For the initial
rollout only, -PublishDns -ExpectedSha <farm-and-house-commit> -PreviousSha
<office-ledger-sawti-commit> checks certificates, identities and redirects
before adding only missing A records. Subsequent independent releases do
not require the initial versions or mutate any DNS or host rules.
