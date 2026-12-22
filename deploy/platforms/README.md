# HRB Business Smart House

Use Node 24.2+, Git, Bash and the authenticated Google Cloud CLI in the root
of halavhrb-core/hrb-engine. Run npm run test:platforms before release.
Each command selects one platform. An app release never edits DNS or other services.

| UI | Directory | Build | Deploy | Host | Cloud Run |
| --- | --- | --- | --- | --- | --- |
| مَدار الأعمال | apps/business | npm run build:business | npm run deploy:business | hrb.it.com | hrb-engine |
| دِيوان الأعمال | apps/office | npm run build:office | npm run deploy:office | office.hrb.it.com | hrb-office |
| مِيزان | apps/ledger | npm run build:ledger | npm run deploy:ledger | ledger.hrb.it.com | hrb-ledger |
| مَلاذ | apps/smart-house | npm run build:house | npm run deploy:house | house.hrb.it.com | hrb-house |
| صَوتي ستوديو | apps/sawti | npm run build:sawti | npm run deploy:sawti | sawti.hrb.it.com | hrb-sawti |

## Business

Install the locked pnpm dependencies first. build:business runs the Vite entry.
The production Docker build uses the existing HRB705 source allowlist, including
the Business entry and excluding the four other app directories. The release
command first verifies the live site against the canonical branch. If aligned,
it exits without changing traffic. If a release is needed, use the existing Doha
builder to prepare a tagged revision without traffic. Set HRB_BUSINESS_REVISION
to its exact Cloud Run revision and run deploy:business from the canonical HEAD.
The command gates promotion on SHA, database readiness, health and the public
page. An unsuccessful post-promotion verification restores the prior revision.
Never use the legacy Dammam submission mode for the Doha environment.

## Four independent frontends

For each release use a clean, reviewed commit. Only committed inputs enter
the release. The build creates a fresh upload directory with a new Dockerfile,
a static HTTP server, a Cloud Build config and that product's allowlisted files.
Small allowlisted files travel inline in the build request. The builder never
needs access to the source bucket. The image is built in me-central1, pushed to the existing hrb repository and
selected by digest. No engine variables, secrets, database or user session are
required. The service identity is hrb-<platform>-web@halavhrb.iam.gserviceaccount.com
without project roles. Ingress uses the existing external managed load balancer.
A first deployment starts behind that ingress. Later updates probe /healthz
and restore the previous revision on failure. Check the reported sha against
the release commit for that service independently of the Business SHA.

Office uses the pinned directory from hrb-office-services to prepare drafts.
Ledger keeps entries in page memory until exported. House derives review options
from Smart Edge source kinds. It cannot arm or control devices. Sawti processes
audio in the browser. For optional offline isolation put the pinned isolate.py
next to the downloaded launcher and install NumPy. Set HRB_AUDIO_ISOLATE to the
approved local engine for the test:audio and build:local scripts in apps/sawti.
The private engine never belongs in the public image.

## One-time routing

Existing project halavhrb, global IP 35.227.222.78 and zone hrb-it-com.
Each service uses a same-region serverless NEG hrb-<platform>-neg and a global
HTTP backend hrb-<platform>-backend with EXTERNAL_MANAGED. Keep the apex and
www certificate entries. The four additional hostnames use hrb-platforms-dns
in hrb-web-map. Leave the four certificate authorization CNAMEs for renewal.

Use routing.ps1 with the authenticated project configuration. -SelfTest is
offline. With no arguments it validates the existing maps and expected fallback.
-ApplyMaps adds the four host rules to hrb-https-map and hrb-http-redirect with
optimistic locking. For the initial rollout only, -PublishDns -ExpectedSha
followed by the shared initial commit checks the certificate, each hostname at
the load balancer and HTTP redirects before adding missing A records together.
Never repeat initial provisioning as part of an individual service update.
