## W05 authenticated-review binding for authorized local export — 2026-10-26

PR79 code head `1a6dc63530a9be1798c902448d6a15e43589c71c` connects the prior server-recorded owner decision to the existing local product-video export package without opening CP-03 publication. An `AUTHORIZED_LOCAL` package now fails closed unless it receives both the exact local review receipt and the corresponding server review receipt. The exporter binds the package request hash, video hash and actual local-review file SHA-256, requires the fixed approved/right-verified outcome, rejects an older server timestamp, and records only hashed actor/decision bindings in the manifest.

Synthetic packages preserve the prior disconnected path but now state `authenticated: false` explicitly. Authorized bundles record `authenticated: true` plus the server-receipt SHA-256; review receipts themselves are not copied into the seven-file customer handoff. Changed local hashes, requested changes, rejection, malformed server receipts and missing server evidence all block export. Every manifest, index and bundle remains `NOT_PUBLISHED`; no `OWNER_APPROVED`, `PUBLISH_DRAFT`, provider or network path was added.

Local synthetic/structural validation is **24/24 PASS**: sixteen product-package cases plus eight server-review policy/router/store cases. Exact GitHub readback is **2/2 PASS**. This proves local receipt binding and fail-closed behavior, not an authenticated HTTP call or database event: the four disposable PostgreSQL review cases remain **0/4 executed**, and exact head exposed **0 Actions runs / 0 statuses**. TypeScript, build, authenticated HTTP/browser and real customer export remain unexecuted.

No dependency, migration, customer data, external provider, production setting, merge, deployment or publication changed. n8n remained unavailable with transient `-32603`; Cursor/Slack remains `READY_NOT_DELIVERED`.

Next: restore GitHub Actions job creation; run `pnpm test:content-video-renderer`, `pnpm test:content-jobs:postgresql`, `pnpm check` and `pnpm build` on exact SHA `1a6dc63530a9be1798c902448d6a15e43589c71c`; then exercise the platform-owner route and export consumer together using disposable PostgreSQL and an authenticated HTTP/browser session before any customer media handoff.

## W05 server-authenticated local-export review boundary — 2026-10-26

PR79 code head `02574e7e8cb397525008939ff160db4198e341bc` adds a platform-owner-only server route and immutable, tenant-scoped event for the existing local product-video review decisions. The route derives the actor from the authenticated server context; callers cannot supply an actor identity. It binds the exact package request, video and prior local-review receipt hashes, serializes concurrent retries on the tenant/job row, replays only an identical decision, and fails closed on a changed decision, corrupt event or foreign tenant.

This boundary intentionally does **not** mutate `approved_by`, `approval_reference` or `approved_at`, does not move the content job out of `REVIEW_REQUIRED/REVIEW`, and never creates an `OWNER_APPROVED` or `PUBLISH_DRAFT` stage. Approval means only `READY_FOR_MANUAL_LOCAL_EXPORT`; every receipt remains `NOT_PUBLISHED`. The existing local package and renderer stay intact.

Local synthetic validation is **22/22 PASS**: the previous fourteen product-package cases plus eight new policy/router/store cases. Exact GitHub readback is **8/8 PASS**. Four disposable PostgreSQL cases are declared for two-tenant isolation, six-way concurrency, identical replay, changed-decision conflict and publication-field readback, but **0/4 executed**. Exact head exposed **0 Actions runs / 0 statuses**; TypeScript, build, database and authenticated HTTP/browser acceptance therefore remain unexecuted.

No dependency, migration, customer record, provider connection, external export, production setting, merge, deployment or publication changed. n8n remained unavailable with transient `-32603`; Cursor/Slack remains `READY_NOT_DELIVERED`.

Next: restore GitHub Actions job creation and run `pnpm test:content-video-renderer`, `pnpm test:content-jobs:postgresql`, `pnpm check` and `pnpm build` on exact SHA `02574e7e8cb397525008939ff160db4198e341bc`; then prove the authenticated owner decision and tenant-isolated readback over HTTP/browser before any customer export or CP-03 publication stage.

## W04 source-bound component-index artifact and verification receipt — 2026-10-26

PR79 code head `be42ab9d19904c3b6f6d3b4fe5a9a6034a3532eb` completes the evidence path added by the preceding W04 package. The existing `asset:inventory` command now writes a standalone `artifacts/component-consumer-index.json` bound to the exact source SHA and generation time. A standard-library verifier checks the schema, source binding, deterministic uniqueness/order, evidence/status invariants and every coverage total, then writes `artifacts/component-consumer-index-verification.json` with the artifact SHA-256.

The verifier fails closed on an expected-source mismatch, invalid evidence promotion, duplicate/unsorted components or inconsistent coverage. `NOASSERTION`, missing direct test imports and unproven consumers remain explicit warnings; they are not rewritten as zero, success or adoption approval. A PASS receipt proves only structure, source binding and internal consistency—not installation, runtime execution, vulnerability status, performance, production use or customer acceptance.

Local synthetic validation is **20/20 PASS**: 7 verifier/CLI cases, 6 consumer-index cases, 4 SBOM-license cases and 3 integrated generator cases. The workflow startup validator is **14/14 PASS**, including the modified canonical workflow. Exact GitHub readback is **6/6 PASS**. At inspection both code and prior evidence heads exposed **0 Actions runs / 0 statuses**; therefore the full-repository artifacts, actual counts, frozen install, `pnpm audit`, TypeScript and build remain unexecuted.

No dependency, lockfile, database, customer data, provider, production setting, merge, deployment or publication changed. n8n remained unavailable with transient `-32603`; Cursor/Slack remains `READY_NOT_DELIVERED`.

Next: restore GitHub Actions job creation and run the canonical asset-inventory job on exact head `be42ab9d19904c3b6f6d3b4fe5a9a6034a3532eb`; accept the generated report only when the source-bound verification receipt is PASS, then review all warning rows before any dependency decision.

## W04 direct-component consumer and evidence index — 2026-10-26

PR79 code head `a2418fea4ef60c6cc016643218fc327a93a4b4bc` extends the existing asset-inventory/SBOM path; it does not add a second inventory engine or dependency. Every direct runtime and development declaration is now indexed with its manifest location, declared specifier, exact versions available from the pnpm lock, lock-derived license claims, active source/script consumers, direct test imports, purpose, customer impact and an explicit alternative disposition.

The truth boundary is fail-closed: a declaration is not installation or runtime evidence, missing license metadata remains `NOASSERTION`, archived source variants do not prove active use, and a component with no active source or canonical script consumer is marked `REVIEW_BEFORE_RETENTION_OR_REMOVAL` rather than removed or upgraded. Active consumers retain `KEEP_EXISTING_NO_REPLACEMENT_GAP_PROVEN`; this is not an approval of security, compatibility, performance or production use.

Local synthetic validation is **13/13 PASS**: 6 consumer-index cases, 4 SBOM-license cases and 3 integrated inventory-generator cases. Exact GitHub readback is **6/6 PASS**. The full repository inventory, exact component counts, frozen installation, `pnpm audit`, TypeScript and build were not executed locally. At inspection time the exact code head had **0 Actions runs / 0 statuses**, so CI acceptance remains blocked before job execution.

No dependency version, package lock, database, customer record, provider connection, production setting, merge, deployment or publication changed. Cursor/Slack remains `READY_NOT_DELIVERED`; n8n remains unrecorded because preferences/table access returned transient `-32603`.

Next: restore GitHub Actions job creation and run `pnpm test:asset-inventory`, `pnpm asset:inventory` and `pnpm audit --prod --audit-level=high` on exact code head `a2418fea4ef60c6cc016643218fc327a93a4b4bc`; review every `UNPROVEN` and `NOASSERTION` row before any retention, removal or replacement decision.

## W03 complete browser-session termination — 2026-10-26

PR79 code head `cbb544fbaa7c750358934baa63a8a030d83bf60f` closes one shared logout gap across the full tRPC application, the phase-one onboarding router and the REST authentication route. Previously both tRPC logout procedures cleared only an access/legacy cookie; the isolated onboarding refresh cookie could remain and the refresh endpoint could issue a new access session after the user had selected logout.

The package adds one shared fail-closed termination policy and reuses the existing server refresh-token revoker. Every logout now attempts, in order, server refresh revocation and clearing of the access, refresh and legacy cookies using their real paths. A non-sensitive receipt distinguishes `REVOKED`, `NO_REFRESH_TOKEN`, `UNAVAILABLE` and `ERROR`; it never returns token, tenant, cookie value or exception text. All cookie clears are attempted even if revocation or one adapter clear fails, while `success` remains false when cleanup is incomplete instead of silently claiming full termination.

Local session-policy acceptance passed **31/31** cases, including **7/7** new termination cases and the mapped onboarding access/refresh boundary. Exact GitHub readback matched **9/9** files. Exact-head run [40283755834](https://github.com/halavhrb-core/hrb-engine/actions/runs/40283755834) again ended `BuildFailed/startup_failure` with **0 jobs** and **0 statuses**, so TypeScript, build, PostgreSQL-backed revocation and browser login/logout/refresh remain unexecuted rather than passed or failed.

No production/customer data, dependency, schema, connector, merge or deployment changed. n8n preferences remain unavailable with transient `-32603`, so no duplicate-unsafe table row was inserted. Cursor/Slack delivery remains `READY_NOT_DELIVERED`.

**Next:** restore GitHub Actions job creation; run `pnpm test:onboarding-config`, `pnpm check:onboarding`, `pnpm check`, `pnpm build`, the synthetic PostgreSQL auth/session suite and a browser login → logout → refresh-denied journey on exact SHA `cbb544fbaa7c750358934baa63a8a030d83bf60f`.

## W02 repeatable GitHub Actions startup-truth gate — 2026-10-26

PR79 code head `4ef659c02efe72164b81593268f2cbdf78c95537` adds a standard-library-only, fail-closed classifier for GitHub Actions failures that occur before any job starts. It binds the last successful run, first startup failure, both workflow-file inventories and the latest exact-head run. The previously recorded success-to-failure boundary remains unchanged; this package turns that known boundary into repeatable executable truth rather than re-diagnosing it.

Local acceptance passed **6/6** classifier cases, all **13/13** workflow definitions passed the repository startup validator, and exact GitHub source readback matched **3/3** changed files. The push produced exact-head run [40278259032](https://github.com/halavhrb-core/hrb-engine/actions/runs/40278259032): event `push`, path `BuildFailed`, conclusion `startup_failure`, **0 jobs** and **0 commit statuses**. With byte-identical 13-file workflow inventories across the known transition, the classifier returns `CONTROL_PLANE_OR_EVENT_REGISTRY_BLOCKER` without guessing whether the administrative cause is Actions enablement, billing/quota, an action allow-list or event-registry state.

This supersedes current use of wrapper-derived “0 Actions runs” observations: branch runs do exist, but the exact-head run is a synthetic pre-job failure. Therefore PostgreSQL, TypeScript, build and browser gates are **unexecuted**, not failed or passed. No production/customer data, dependency, database, connector, merge or deployment changed. n8n remained unavailable with transient `-32603`, so no duplicate-unsafe evidence row was inserted. Cursor/Slack delivery remains `READY_NOT_DELIVERED`.

**Next:** the owner/admin must inspect organization/repository Actions enablement, billing/quota, action allow-list and event-registry state, restore real job creation, then rerun exact SHA `4ef659c02efe72164b81593268f2cbdf78c95537`. Only after jobs exist should the 11 CP-03 PostgreSQL cases, TypeScript, build and authenticated browser/owner review gates be evaluated.

## W05 atomic local export bundle — 2026-10-26

PR79 code head `2055a91fd47d3c4bca9177cf7ca4e641af3d590e` turns the approved W05 package from a manifest-only state into an actual local export directory. After an exact accepted review receipt, the service copies only seven allow-listed artifacts—MP4, JPEG preview, local review HTML, Arabic script, storyboard, Arabic WebVTT and rights manifest—into a new `manual-export` directory. The directory is assembled under a unique temporary name and renamed only after every copied hash matches, so a partial directory is never silently overwritten.

The export includes a deterministic index with file name, media type, byte count and SHA-256 plus a separate bundle receipt bound to the package request, video and review-receipt hashes. Raw review evidence and internal renderer/package receipts are excluded. Replay validates the index and all copied files; copied-file tampering, source tampering, conflicting review, rejected/change-request review and a pre-existing partial export fail closed. The copied MP4 was read back with ffprobe as a playable two-second file.

The expanded product-package suite passed **14/14** and the combined execution-truth/renderer/package suite passed **25/25** on Node v24.22.1. Exact GitHub source readback matched **2/2** files. Disposable bundle receipt: seven files, video SHA-256 `18f3e274173aa76c017649d2f7abf99f11c239be4c9fd59d8d751b70a3dbdfac`, index SHA-256 `3ae7e420a977a6cb2d1a40fe0b53263831c2f1597febde211652b7c9cc93bd31`, review-receipt SHA-256 `88f45dec0611911fc1faf1714bc913455cb6df478a94e801bcc503471274c998`. Temporary media and export files were removed after verification.

Acceptance remains blocked: the exact code SHA has **0 Actions runs / 0 statuses**; CP-03 PostgreSQL remains **0/11 executed**; TypeScript, build, server-authenticated owner review and browser acceptance are unexecuted. n8n preference/table reads returned transient `-32603`, so no row was inserted without duplicate verification. Cursor commands remain `READY_NOT_DELIVERED`. This proves a disposable local synthetic export bundle, not a customer export or publication. No dependency, table, migration, connector, customer data, production write, merge or deployment occurred.

**Next:** restore Actions job creation; run the 25 local cases, all 11 CP-03 PostgreSQL cases, TypeScript and build on exact SHA `2055a91fd47d3c4bca9177cf7ca4e641af3d590e`; require server-authenticated owner approval and browser review before creating a customer export.

## W05 resumable local review decision receipt — 2026-10-26

PR79 code head `e438bc890e7c4b9806e85d627720e5fde7590f49` extends the existing product-video package with a deterministic local decision receipt instead of adding another review engine. The saved decision is one of `APPROVE_LOCAL_EXPORT`, `REQUEST_CHANGES` or `REJECT`; each accepts only its fixed allow-listed reason codes. It binds the exact package request hash, video hash and synthetic/authorized-local mode. The supplied evidence reference is stored only as SHA-256.

The receipt truth is explicit: `authenticated=false`, `connectionState=DISCONNECTED_LOCAL_REVIEW` and `publishState=NOT_PUBLISHED`. Approval permits only a manual local export manifest; requested changes and rejection remain export-blocking with fixed next actions. Identical replay returns the existing receipt, while a changed terminal decision or tampered receipt fails closed. Legacy V1 approval receipts remain readable so the existing package is not stranded.

The expanded package suite passed **11/11** and the combined execution-truth/renderer/package suite passed **22/22** on Node v24.22.1. Exact GitHub source readback matched **2/2** files. The previously observed disposable video/captions/rights hashes remained deterministic.

Acceptance remains blocked: the exact code SHA has **0 Actions runs / 0 statuses**; CP-03 PostgreSQL remains **0/11 executed**; TypeScript, build, server-authenticated owner identity and browser acceptance are unexecuted. n8n preference/table reads returned transient `-32603`, so no row was inserted without duplicate verification. Cursor commands remain `READY_NOT_DELIVERED`. No dependency, table, migration, connector, customer data, export, publication, production write, merge or deployment occurred.

**Next:** restore Actions job creation; run the 22 local cases, all 11 CP-03 PostgreSQL cases, TypeScript and build on exact SHA `e438bc890e7c4b9806e85d627720e5fde7590f49`; then replace the explicit disconnected local-review identity with a server-authenticated owner review receipt before any customer export.

## W05 Arabic captions and local media-rights package — 2026-10-26

PR79 tested source head `2e178e69b7c30af0dd74346565066432e03d6600` extends the existing local product-video package rather than creating another media engine. Every product package now emits a hashed Arabic WebVTT track synchronized to the fixed scene durations and a separate rights manifest whose only allowed scope is `LOCAL_OWNER_REVIEW_ONLY`. Image permission references remain SHA-256 only. When local narration is supplied, a matching permission-evidence reference is mandatory, the audio source and evidence hashes are bound to the rights manifest, and an orphan permission claim is rejected.

The owner-review boundary was tightened: an `AUTHORIZED_LOCAL` package accepts only an `AUTHORIZED_LOCAL` review receipt, while a synthetic package accepts only `SYNTHETIC_LOCAL`. Captions and rights-manifest hashes are verified on replay and before manual export; tampering fails closed. The manual export manifest now includes both files and remains `NOT_PUBLISHED` with no network/provider/publication path.

The expanded product-package suite passed **8/8** and the combined execution-truth/renderer/package suite passed **19/19** on Node v24.22.1. Exact GitHub source readback matched **2/2** files. Disposable receipt: video SHA-256 `18f3e274173aa76c017649d2f7abf99f11c239be4c9fd59d8d751b70a3dbdfac`, captions SHA-256 `6cd81445e132bf4b4b1b9b4acbf30e17b3855b8f5776ef8c1a3bc9bcc9d7b15d`, rights-manifest SHA-256 `b0956684f920f979b351bf4b1d16d35d2a3d12ff14a1aadd47b9beae9d547b33`. Temporary media was removed.

Acceptance remains blocked: exact tested source has **0 Actions runs / 0 statuses**; CP-03 PostgreSQL remains **0/11 executed**; TypeScript, build, server-authenticated owner review and browser acceptance are unexecuted. n8n preference/table reads returned transient `-32603`; no row was inserted without duplicate verification. Cursor commands remain `READY_NOT_DELIVERED`. No dependency, table, migration, connector, customer data, production write, publication, merge or deployment occurred.

**Next:** restore Actions job creation; run the 19 local cases, all 11 CP-03 PostgreSQL cases, TypeScript and build on exact SHA `2e178e69b7c30af0dd74346565066432e03d6600`; only after database acceptance bind the package to durable leasing and require server-authenticated owner review before customer export.

## W07 stable owner recovery inbox — 2026-10-26

PR79 code head `5db0e5df8f59991eb039e6ed0764972962acd9d7` strengthens the existing W07 recent-attempt path into a truthful recovery inbox without wiring a client page before PostgreSQL acceptance. Operational errors are now restricted to six fixed codes rather than arbitrary uppercase text. The owner can filter attempts by `STARTED`, `COMPLETED` or `ABANDONED`; every item exposes an explicit next action (`RESUME`, `VIEW_RESULT` or `START_NEW`) and an abandoned attempt exposes only its fixed stop reason.

Pagination now captures a database timestamp on the first page and carries it with the stable `updated_at + attempt_id` cursor. Later pages exclude attempts modified after that snapshot, preventing duplicates or shifting results while the owner works through the list. Tenant and actor still come from the verified session, and rows still omit tenant IDs, actor IDs, idempotency keys and request hashes.

Dependency-free policy and persistence contracts passed **26/26** on Node v24.22.1; shared-module import passed; exact GitHub readback matched **6/6** changed files. The PostgreSQL suite remains **10 declared / 0 executed**, but its paging case was corrected to create three signed-actor attempts before requiring a second page, then update one attempt between pages and verify snapshot non-overlap, stop reason, next action, state filtering and foreign-actor isolation.

No table, migration, dependency, external connector, client page, customer data, production write, business transaction, merge or deployment was added or executed. The exact code SHA has zero visible Actions runs/statuses. n8n preference/table reads again returned transient `-32603`; no row was inserted without duplicate verification.

**Next:** restore Actions job creation and execute the 10-case W07 PostgreSQL gate, source contracts, TypeScript and build on exact SHA `5db0e5df8f59991eb039e6ed0764972962acd9d7`; only after an authenticated receipt should the recovery inbox be wired into the client.

## W07 resumable sector guidance stop and recent readback — 2026-10-26

PR79 code head `fb41874fd70f57e44cc5e657fe709fa754085ee7` extends the existing three-track sector guidance path instead of creating another engine. A signed-in admitted owner can explicitly stop an unfinished first-task attempt using one of five fixed reasons; the same operation key replays without a second event, while later resume or completion fails closed. The terminal measurement is explicit: `abandoned=true`, unfinished duration remains `null`, and a resumed-then-abandoned attempt reports `resumeSucceeded=false` rather than inventing success.

A new bounded `recent` readback returns only the signed actor's attempts inside the verified tenant. It accepts 1–20 rows and a complete `updated_at + attempt_id` cursor, orders by that stable tuple, and omits tenant IDs, actor IDs, idempotency keys and request hashes. The result exposes the existing Arabic track title and first-task resume path; it does not claim completion of the underlying grocery, parts/workshop or e-commerce operations.

Dependency-free policy and persistence contracts passed **25/25** on Node v24.22.1, shared-module import passed, and exact GitHub readback matched **7/7** code/migration files. The disposable PostgreSQL suite now declares **10** cases, including explicit abandonment, replay, terminal-state denial, stable paging, actor isolation and tenant isolation, but executed **0/10** because the exact code SHA has zero visible Actions runs/statuses. TypeScript, build and authenticated HTTP/browser acceptance remain unexecuted.

No dependency, second table, external connector, customer data, production write, business transaction, merge or deployment was added or executed. n8n preference/table reads returned transient `-32603`; no row was inserted without duplicate verification.

**Next:** restore Actions job creation and run `test:sector-guidance:postgresql`, `test:sector-guidance`, TypeScript and build on exact SHA `fb41874fd70f57e44cc5e657fe709fa754085ee7`; require all 10 PostgreSQL cases plus authenticated owner stop/recent-readback before wiring a client resume panel.

## W06 isolated cashier operational readback — 2026-10-26

PR79 code head `e9e66477b6ac77e4e6d702707fdd93915cbdc1b6` extends the existing isolated cashier/payment simulation instead of adding another payment engine. A new `listRecent` query returns a tenant- and terminal-scoped page of recent synthetic attempts ordered by the stable `(created_at,payment_attempt_id)` tuple. Page size is restricted to 1–50 and a resume cursor is accepted only when timestamp and attempt UUID are both present.

The list deliberately omits tenant IDs, idempotency keys and request hashes. It returns only simulation attempt/readback fields plus a per-currency terminal summary. Counts and approved minor-unit totals are returned as PostgreSQL text so large monetary aggregates are not rounded through JavaScript numbers; absent currencies remain absent rather than being invented as zero rows. The response remains explicit: `mode=SIMULATION`, `collected=false`, `redacted=true`.

Dependency-free policy and persistence contracts passed **34/34** on Node v24.22.1, and exact GitHub source readback matched **6/6** files. The disposable PostgreSQL suite now declares **16** cases, including bounded pagination, tenant/terminal isolation, cursor non-overlap and per-currency summary, but none ran because the exact code SHA has zero visible Actions runs/statuses. Frozen install, TypeScript, build and HTTP acceptance remain unexecuted.

No provider, card/PIN field, collection, invoice, stock movement, customer data, production write, merge or deployment was added or executed. n8n preference/table reads returned transient `-32603`; no row was inserted without duplicate verification.

**Next:** restore Actions job creation and run `test:payment-simulation:postgresql`, `test:payment-simulation`, TypeScript and build on exact SHA `e9e66477b6ac77e4e6d702707fdd93915cbdc1b6`; require all 16 PostgreSQL cases and authenticated HTTP readback before exposing this operational query in a client page.

## W05 narrated offline owner-review bundle — 2026-10-25

PR79 code head `61e5e8d428eb7560f1245ae585ad07112d019a7c` extends the existing local `VIDEO_COMPOSE` executor rather than adding another content engine. An optional narration file must resolve inside the authorized workspace, use an allow-listed audio type, contain a real audio stream and stay within 60 seconds. FFmpeg normalizes it toward -16 LUFS, resamples it to 48 kHz stereo, pads/trims it to the exact scene duration and encodes AAC. The prior synthetic-silence path remains available.

Every render now also extracts a midpoint JPEG preview and writes a self-contained Arabic `review.html` that points only to local `video.mp4` and `preview.jpg`, states **بانتظار مراجعة المالك — غير منشور**, and contains no script or external URL. Receipt version 2 binds the narration source, video, preview and review page by SHA-256. Replay verifies all saved hashes; changed narration under the same key conflicts, outside-workspace audio is denied, and a modified review file fails closed.

The expanded behavioral suite passed **4/4**. The narrated synthetic artifact is 3 seconds and 53,921 bytes at 720×1280 H.264/yuv420p with AAC stereo/48 kHz. Its video SHA-256 is `4dabaf1cfcfb92625c7adc78a7282f1a2bf8b755a0428e370f533b4dfffafb86`; preview and review hashes are recorded in `docs/operations/evidence/HRB_W05_NARRATED_OFFLINE_REVIEW_20261025.json`. Exact GitHub readback matched **2/2** code files.

This is synthetic local acceptance, not customer media, measured human-Arabic narration quality, browser review, server-backed owner approval, CP-03 completion, export or publication. The exact code SHA has zero visible Actions runs/statuses; PostgreSQL, frozen install, TypeScript and build remain unexecuted. No dependency, customer data, provider call, production write, merge or deploy occurred. n8n returned transient `-32603`, so no row was inserted without duplicate verification.

**Next:** restore Actions job creation and execute CP-03 PostgreSQL, the narrated renderer, TypeScript and build on exact code SHA `61e5e8d428eb7560f1245ae585ad07112d019a7c`; only after acceptance bind the bundle to durable leasing and server-backed owner review.

## W05 local Arabic product-video renderer acceptance — 2026-10-25

PR79 code head `fa47a5ab06b93c206547637ee157406437925dd4` adds the missing local `VIDEO_COMPOSE` execution boundary without replacing the existing nine-stage content model, durable CP-03 store or canonical workflow. It accepts one to six images only from an authorized workspace, normalizes Arabic captions, composes a 720×1280 H.264/AAC MP4 through FFmpeg/libass, probes the output, and atomically commits the video plus a receipt containing request/source/video hashes. Shell execution, network access and publication are absent. A repeated identical job key verifies the prior video hash and returns a replay receipt; changed input conflicts, and real paths outside the workspace fail closed.

The dependency-free acceptance produced a disposable synthetic 4-second MP4: **35,785 bytes**, H.264/yuv420p at **720×1280**, AAC stereo/48 kHz, video SHA-256 `82b827e2156c34c672c9d60f74fcbb31b63658094b018bbfb595ff3b8c9a78e7`. Both Node tests passed, including idempotent replay, changed-request conflict and path isolation. Module import, JavaScript syntax and exact GitHub readback of all four changed files passed. The existing canonical CI now calls the same renderer acceptance command; no workflow was created or dispatched.

This is a local synthetic rendering receipt, not a customer video, durable worker completion, owner review, export, publication or 10–15 minute SLA result. The renderer is deliberately not connected to `content_jobs`/`content_stage_runs` until the existing eleven-case PostgreSQL gate succeeds. At the check, the exact code SHA had zero visible Actions runs and statuses; frozen install, TypeScript, build, PostgreSQL and browser review remain unexecuted. No dependency, customer data, external provider, production write, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W05_LOCAL_VIDEO_RENDERER_20261025.json`. n8n preference/table access returned transient `-32603`, so no duplicate-unsafe row was inserted.

**Next:** restore Actions job creation; execute the CP-03 PostgreSQL gate, renderer, TypeScript and build on exact code SHA `fa47a5ab06b93c206547637ee157406437925dd4`; only then bind `VIDEO_COMPOSE` to durable leasing and owner review.

## W04 scoped onboarding component inventory gate — 2026-10-25

PR79 code head `f417668be58cd8af05ca33f2c56bc492dcde3f66` upgrades the existing onboarding artifact gate from package names to exact observed component identities. The Vite bundle graph now records installed client package name, version, license declaration and module count; the server side joins esbuild's observed external imports to the dedicated onboarding runtime lock. The build emits `component-inventory.json` with location, purpose, customer impact, test evidence, explicit retain/replace decision, coverage gaps and `NOT_ACCEPTED` truth. Missing identity or runtime-lock data, duplicate identities and the four reviewed forbidden packages fail closed. Missing or license-file claims remain `NOASSERTION`.

The dependency-free behavioral suite passed **9/9** on Node v24.22.1. Exact GitHub readback matched **6/6** changed files and syntax checks passed **3/3** for the modified build/config/test modules. No dependency, table, endpoint or external component was added or upgraded.

Exact-head [Actions run 40224089407](https://github.com/halavhrb-core/hrb-engine/actions/runs/40224089407) ended `startup_failure` with path `BuildFailed` and **0 jobs**. Therefore the scoped build did not generate a real `component-inventory.json`; installed license text hashes, security, performance, TypeScript, application tests and production behavior remain unexecuted. n8n preferences/table access returned transient MCP `-32603`; no row was inserted. No customer data, production write, provider call, merge or deployment occurred.

## W02/W03 real delivery-queue behavior and exact CI startup receipt — 2026-10-25

PR79 code head `efe5ad2c6731fe5bccdc613165807f309e7e4c5a` replaces the journey tracker's manually managed array with a bounded delivery coordinator that is used by the browser and exercised directly. The coordinator proves the full same-tab sequence: an unacknowledged `STARTED` is never stored; its server acknowledgement makes later sequence 2+ events durable; a fresh coordinator restores the exact continuation after reload; acknowledgement clears it; 401/400/409 rejection discards every queued event for that visit. Queue overflow rejects the new event without advancing sequence or dropping the ordered head, corrupt saved data is removed, and storage denial preserves in-memory delivery.

Local dependency-free journey contracts passed **33/33** on Node v24.22.1, including **7 behavioral delivery cases** rather than source-text assertions alone. Exact GitHub readback matched **5/5** changed files and the new behavioral suite is wired into canonical `test:onboarding`. No dependency, table, endpoint, alternate telemetry store or customer data was added.

The exact code triggered [Actions run 40219816717](https://github.com/halavhrb-core/hrb-engine/actions/runs/40219816717), which ended `startup_failure` with **0 jobs** and path `BuildFailed`. The full canonical workflow definition was read before any possible execution; no workflow was dispatched or rerun. This is a pre-job GitHub Actions control, not a PostgreSQL/test/build result. The connector cannot read repository/organization Actions settings, policy or billing, so owner administration remains required. PostgreSQL/HTTP, TypeScript, build and real-browser reload acceptance are unexecuted. n8n preferences/table access again returned transient MCP `-32603`; no row was inserted.

## W03 acknowledged journey reload outbox — 2026-10-25

PR79 code head `003cc06185b7896fd641e5299279b411780d35a8` closes the previously recorded live-page-only retry gap without creating a second telemetry store. After the server acknowledges a visit's `STARTED` event, later fixed-code events for that visit are copied to a versioned, bounded `sessionStorage` outbox. A reload in the same browser tab restores the ordered continuation queue and retries it through the existing authenticated journey endpoint. `STARTED` and sequence one are never persisted, so an anonymous or unacknowledged visit cannot be started later under a different signed-in owner. A 401, malformed event or server scope/sequence conflict discards that visit's saved continuations.

The outbox parser accepts only the seven existing page codes, four continuation event types, five fixed reasons, UUID visit IDs, sequences 2–1000, exact object keys, at most 100 records and strictly increasing per-visit sequence on one page. It rejects unknown fields, URLs, free text, identity fields, sequence one and oversized queues. No tenant, actor, email, IP address, user-agent or raw URL is stored. The boundary is intentionally same-tab reload/navigation only: tab close, browser restart and cross-device recovery are not claimed.

Dependency-free policy/source contracts passed **26/26** on Node v24.22.1. Exact GitHub readback matched **5/5** changed files, including the canonical `test:onboarding` script wiring. The exact code SHA had **0 Actions runs and 0 commit statuses** at the check; the existing four PostgreSQL/HTTP telemetry cases, TypeScript, build and browser reload acceptance remain unexecuted. No customer data, provider call, dependency addition, production write, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W03_JOURNEY_RELOAD_OUTBOX_20261025.json`. n8n access remained transiently blocked by MCP `-32603`; no row was inserted.

## W03 owner-visible journey resume and complete-visit readback — 2026-10-25

PR79 code head `7d9f878c5c2924bd06718d43b6f1cbaf5fb1663d` turns the existing journey audit path into an owner-visible server readback. The isolated onboarding UI reads the latest complete visit summaries for the verified actor and tenant, labels open/blocked/stopped/completed state, preserves null for unfinished duration, and lets the owner scroll to the matching registration section. Successful camera read, server-confirmed scan draft, business-identity save, owner review, session read/revoke and status review emit explicit completion events; the panel refreshes only after a server event receipt.

Two reliability defects were closed. The browser now retains the exact failed event at the queue head with bounded backoff and online recovery, so later sequences cannot overtake it and create a permanent gap. The server now ranks at most 20 visit IDs and retrieves every event for each selected visit; it no longer cuts an arbitrary 500-row tail that could omit `STARTED` and fail the full readback. Anonymous visits are discarded on 401 rather than being attributed after a later login. The retry queue is memory-bound to the live page; an unacknowledged event is not claimed durable across a browser reload.

The disposable PostgreSQL/HTTP suite now contains four actual telemetry tests: anonymous denial plus replay/conflict/server-time semantics, tenant/actor isolation, eight concurrent same-sequence retries converging on two stored events, and a 21-visit bounded readback returning 20 complete summaries with `truncated=true`. These cases are declared but unexecuted. Local dependency-free contracts passed **19/19** on Node v24.22.1 and exact GitHub readback matched **5/5** changed files. No Actions run or status existed for the exact code head, so PostgreSQL/HTTP, TypeScript, build and browser acceptance remain unexecuted.

No customer data, provider call, dependency addition, production write, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W03_JOURNEY_RESUME_READBACK_20261025.json`. n8n preferences/table reads returned transient MCP `-32603`; no row was inserted. Next: run exact SHA `7d9f878c5c2924bd06718d43b6f1cbaf5fb1663d` through canonical CI and require the four telemetry PostgreSQL cases plus TypeScript/build/browser receipts before accepting owner-visible resume.

## W03 resumable onboarding journey telemetry — 2026-10-25

PR79 code head `9e6d62a47590ce5da40d4a7ade7a65520f14a1d9` adds a real browser-to-PostgreSQL telemetry path inside the isolated registration surface. Seven fixed page codes cover the onboarding home, camera scan, scan draft, business identity, owner review, session security and status review. The browser records explicit start, block, resume and stop events; the server supplies timestamps and computes terminal and blocked durations. Active or still-blocked durations remain null rather than becoming zero.

Writes require the verified server-backed tenant administrator. Tenant and actor are derived from the session, not request input. Every visit is serialized with a tenant-scoped PostgreSQL advisory transaction lock; an exact sequence replay returns the original receipt while changed payloads, sequence gaps, cross-actor/page reuse and invalid transitions fail closed. The existing append-only `business_onboarding_audit_log` is reused; no table, database or dependency was added. Readback is limited to the signed-in actor and tenant.

Privacy boundaries are explicit: no raw URL, IP address, user-agent or free-text delay reason is stored or returned. Only fixed page/event/reason codes and server timestamps enter the audit detail. Local dependency-free contracts passed **15/15** on Node v24.22.1, and exact GitHub readback matched **6/6** changed files. PostgreSQL/HTTP, TypeScript, build and browser acceptance remain unexecuted because the exact code head has no Actions run or commit status.

No customer data was used in this attempt; no provider, production write, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W03_ONBOARDING_JOURNEY_TELEMETRY_20261025.json`. n8n preference access returned transient MCP `-32603`; no row was inserted. Next: run the exact SHA in canonical CI and require unauthenticated denial, tenant/actor isolation, concurrent replay, conflict, null-open-duration and terminal/block-duration PostgreSQL receipts plus TypeScript/build before calling the tracker accepted.

## W03 active-device session inventory and one-device revocation — 2026-10-25

PR79 code head `7ba57fc266ad217bfbdf25b62b0d5bc0c0acc45f` adds an end-to-end session-management path to the isolated registration UI. The authenticated owner can read only active, unexpired sessions belonging to the verified user and tenant, see which record is the current signed session, and revoke one exact session without dropping every device. A current-session revocation clears the browser credentials only after the PostgreSQL update and immutable `session_revoked_by_owner` audit commit. Missing, expired, already-revoked and foreign-user targets return no successful receipt.

The response deliberately excludes network addresses and raw user-agent strings. Server-side policy reduces the stored agent to broad device/browser categories; the UI shows those categories plus created/expiry times, refreshes the list from the server after revocation, and retains the existing all-device emergency action. The disposable HTTP/PostgreSQL suite now declares user/tenant isolation, current-session marking, foreign-target denial, exact non-current revocation, readback removal, one audit receipt and current-session invalidation.

Local dependency-free session policies passed **14/14** on Node v24.22.1 (**6** management + **8** rotation/context). Exact GitHub readback passed for **9/9** changed files. The new PostgreSQL/HTTP case raises the declared session cases to five; none ran in this environment. TypeScript and build are also unexecuted, and no Actions run or status was associated with the exact code SHA at the recorded check.

No customer data, provider call, dependency addition, production write, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W03_SESSION_DEVICE_MANAGEMENT_20261025.json`. n8n preference access still returns transient MCP `-32603`; no row was inserted. Next: execute the exact code SHA in canonical CI and require all five session cases, full onboarding PostgreSQL, TypeScript and build receipts before accepting device-session management.

## W03 refresh retry context binding and stolen-token chain revocation — 2026-10-25

PR79 code head `6ff3bdd97346cc73035527334ac557911ba1ec40` closes the remaining ambiguity inside the ten-second concurrent-refresh retry window. The deterministic successor is now derived from the old opaque refresh value, the server secret and a normalized request context (network address plus browser agent). Legitimate same-context concurrent retries still converge on one successor. A replay from a different context cannot derive the recorded successor, transactionally revokes every session in that user's chain, records `refresh_token_context_mismatch`, clears the browser credentials and returns unauthorized. The request context is an HMAC input and is not stored in the refresh-token column.

The dependency-free policy contracts passed **8/8** locally on Node v24.22.1. Exact GitHub readback passed for **5/5** changed files. The disposable onboarding suite now declares a fourth session case: rotate once, replay the predecessor with a different browser agent inside the grace window, require HTTP 401, zero active sessions, one immutable mismatch audit and denial of the successor. That PostgreSQL/SMTP case, the earlier three cases, TypeScript and build are unexecuted. No Actions run or commit status was associated with the exact code SHA at the recorded check.

No customer data, provider call, dependency addition, production write, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W03_REFRESH_CONTEXT_BINDING_20261025.json`. n8n preference access still returns transient MCP `-32603`; no row was inserted. Next: execute the exact code SHA in canonical CI and require all four session cases, full onboarding PostgreSQL, TypeScript and build receipts before accepting session behavior.

## W03 atomic refresh rotation and fail-closed all-device logout — 2026-10-25

PR79 code head `f120b5e81d7fb860a662a67cb0398d48383430da` closes two server-session reliability gaps in the registration runtime. Refresh rotation now locks the presented session row inside one PostgreSQL transaction. The first request creates one successor; retries during a bounded ten-second window derive the same opaque HMAC successor token and reuse that single active row. Reuse after the grace window still revokes all user sessions. Raw refresh tokens are not stored.

All-device logout now performs the active-session update and immutable audit receipt in one transaction, returns the exact number of newly revoked sessions, and throws when the database or user record is unavailable. The route clears browser credentials only after the revocation transaction succeeds, so a database outage can no longer be reported as successful logout.

The dependency-free policy contracts passed **7/7** locally on Node v24.22.1. Exact GitHub readback passed for **7/7** changed files. The disposable onboarding suite now declares eight concurrent refresh requests converging on one successor session while keeping tenant readback valid, plus the earlier platform-name rejection and all-device/two-institution cases. These PostgreSQL cases, TypeScript and build are unexecuted. No Actions run or commit status was associated with the exact code SHA at the 2026-10-25T12:00:26.000Z check.

No customer data, provider call, production write, dependency addition, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W03_ATOMIC_SESSION_ROTATION_20261025.json`. n8n preference access still returns transient MCP `-32603`; no row was inserted. Next: run exact SHA through canonical CI and require all three database-backed session cases, full onboarding PostgreSQL, TypeScript and build receipts before acceptance.

## W03 revocable browser sessions and one-click all-device logout — 2026-10-25

PR79 code head `f6b236f17ecde975669650ce3bbb50a112d5871c` replaces the registration surface's long-lived stateless browser credential with the existing server-backed session contract for every current sign-in path: verified email subscription, email OTP login, password login/reset, Google signup, Microsoft signup/login and the canonical provider callback. The browser receives a 30-minute access credential and a rotating refresh credential; the isolated onboarding boundary preserves its own cookie names and caps its refresh lifetime at eight hours. Direct Express consumers now accept the same validated server session instead of depending only on the legacy SDK cookie.

The onboarding client retries one failed tRPC request only after a successful same-origin refresh. A new owner action, **خروج من كل الأجهزة**, calls the now-scoped `/api/auth/logout-all`; the endpoint verifies the session-backed access cookie, revokes every database session for that user and clears access, refresh and legacy cookies. The disposable PostgreSQL/loopback-SMTP suite now declares an all-device revocation case proving the first institution loses every session while the second institution remains readable. The existing rotation case was updated for the account-creation session.

Exact remote readback passed for **13/13** changed files. The exact three locally available boundary blobs matched GitHub and the direct middleware contracts passed **9/9** on Node v24.22.1. No provider callback, PostgreSQL case, TypeScript check or build ran locally. At the 2026-10-25T11:06:31Z check, GitHub exposed no Actions run or commit status for the exact code SHA, so this remains source-level progress rather than accepted login/revocation behavior.

No customer data, external identity-provider call, production write, merge or deployment occurred. Evidence: `docs/operations/evidence/HRB_W03_REVOCABLE_BROWSER_SESSIONS_20261025.json`. n8n preferences/table access still fails with transient MCP `-32603`; no row was inserted. Next: run the exact SHA in canonical CI and require both session PostgreSQL cases, the full onboarding gate, TypeScript and build before owner acceptance.

## W03 OTP login and refresh-rotation acceptance extension — 2026-10-25

PR79 code head `fb774835b9fa11191fd3249a3419cd1313332261` extends the existing session-isolation package at the actual authentication boundary. The disposable PostgreSQL/loopback-SMTP suite now requests a login OTP for an enrolled tenant, verifies that login emits only `hrb_onboarding_session` and `hrb_onboarding_refresh_token`, presents the valid refresh token under the platform name `hrb_refresh_token` and requires rejection without revoking the real onboarding session, then rotates the correctly named token and reads the tenant journey back through the new session. The database assertions require exactly one active session after the rejected platform-named attempt and one active/one revoked row after legitimate rotation.

The direct middleware contract now exercises request mutation plus response write/clear interception, not helpers alone. Exact remote blob `95b03de2c5874336102e26489f76a25d4dfeb482` passed **9/9** locally with Node v24.22.1; exact GitHub readback passed for both changed files. The new HTTP/PostgreSQL case is declared but unexecuted: this environment has no approved disposable PostgreSQL runtime, and no Actions run or commit status was associated with the exact code SHA at the 2026-10-25T10:05:29Z check.

This is acceptance-source progress, not accepted login, database, build, browser, merge or deployment. No customer data, external provider, dependency, production database or production runtime was used. Evidence: `docs/operations/evidence/HRB_W03_ONBOARDING_REFRESH_ROTATION_ACCEPTANCE_20261025.json`. n8n preferences/table access still returns transient MCP `-32603`; no duplicate-safe row was attempted. Next: execute the exact SHA in canonical CI and require the OTP/refresh database case plus the existing onboarding PostgreSQL, TypeScript and build receipts.

## W03 onboarding access-and-refresh credential isolation — 2026-10-25

PR79 code head `fd5091383518c0216910aba5d7a00625459a1ebf` closes a session-separation gap in the existing isolated registration runtime. The boundary now drops bearer authorization plus both platform credential cookies (`app_session_id` and `hrb_refresh_token`), maps only the two onboarding names into the canonical verifier/refresh slots, renames both outgoing set/clear operations, and caps both preview credentials at eight hours. OAuth state and ordinary preference cookies remain unchanged. The canonical refresh-cookie name now has one shared source used by the auth router and the onboarding boundary.

Local Node v24.22.1 pure contracts passed **7/7** for platform credential removal, preview credential mapping, conflict preference, write/clear renaming, lifetime caps and OAuth/preference preservation. Two actual HTTP cases are present in the scoped Vitest suite: platform bearer/access/refresh credentials must remain anonymous, and logout must clear only onboarding cookie names. Exact GitHub readback passed for all **5/5** changed files.

Exact-code Actions run [40179453735](https://github.com/halavhrb-core/hrb-engine/actions/runs/40179453735) ended `startup_failure` before creating a job (**0 jobs**). Therefore the two HTTP cases, scoped TypeScript, database-backed authentication, build and browser/provider behavior remain unexecuted. This is source-boundary progress, not login acceptance or deployment. No customer data, external provider call, dependency change, production write, merge or deployment occurred.

Evidence: `docs/operations/evidence/HRB_W03_ONBOARDING_REFRESH_ISOLATION_20261025.json`. n8n project preference/table access returned transient MCP `-32603`; duplicate-safe row insertion was not attempted. Next: restore Actions job creation and rerun exact code SHA `fd5091383518c0216910aba5d7a00625459a1ebf`; require the HTTP/session, TypeScript, onboarding PostgreSQL and build receipts before accepting preview login isolation.

## W02 GitHub Actions success/failure boundary proof — 2026-10-22

The last successful canonical CI run was [38595258397](https://github.com/halavhrb-core/hrb-engine/actions/runs/38595258397) at `d31893e7eb7f3c1a280ddf70624c7c3f87a9d795` on 2026-10-14. Its five jobs all passed: workflow-definition validation, quality with disposable PostgreSQL/typecheck/tests/build, reproducible SBOM/audit, platform identity and PostgreSQL contract. The first subsequent startup failure was [38696455770](https://github.com/halavhrb-core/hrb-engine/actions/runs/38696455770) at direct child `45ee012f2a72e1fb812c8510c838daa679987820` on 2026-10-15. That commit changed only `docs/operations/locks/hrb-hourly-orchestrator.json`; all 13 files under `.github/workflows` had identical names, blob SHAs and sizes across the success/failure boundary.

The first failed run created zero jobs and two non-rerunnable GitHub Actions check suites with zero check runs. This proves the boundary failure was not introduced by a workflow-source edit and was not a PostgreSQL, application-test or build failure. The unresolved class is a repository/organization Actions policy, billing/usage, service or other pre-job control. Exact cause still requires an owner with Actions administration; the connector cannot read those settings. Current PR79 head continues to fail before jobs.

No further CI/source workaround is justified until owner administration restores job creation. After restoration, rerun the current verified head and require the integrity-verified resumable receipt plus four same-SHA build receipts before accepting the item gate or adding inventory movement. No merge, deployment, production/customer-data write or dependency change occurred. Evidence: `docs/operations/evidence/HRB_W02_ACTIONS_SUCCESS_FAILURE_BOUNDARY_20261022.json`.

## W02 exact-head GitHub Actions startup failure — 2026-10-22

GitHub created push run [39697627364](https://github.com/halavhrb-core/hrb-engine/actions/runs/39697627364) for the exact PR79 documentation head `d67c3c1ab0b7615526933446c0e69f4c8ed0c26f`, then completed it as `startup_failure` with path `BuildFailed`. The run has zero jobs; the GitHub Actions check suite `107586343814` has zero check runs and is not rerunnable. Therefore frozen install, disposable PostgreSQL, configuration/session contracts, TypeScript, application tests, the scoped build and receipt verification did not execute. A separate queued Cursor check suite has no check run or delivery receipt and is not evidence of a Cursor task.

The workflow source at blob `355c8b50b365b64b11dda705812b92ce7fa8875f` parses as generic YAML, and its prior exact-source contracts remain 74/74 with the repository workflow validator 1/1. Those source checks do not prove GitHub runtime validity. The connected GitHub endpoint cannot read Actions administration settings, so the exact pre-job cause remains unavailable. Given zero jobs and the historical startup-failure pattern, a repository/organization Actions policy, billing/usage, service or other pre-job control is the leading inference, not a PostgreSQL/application-test result.

Owner action is now required: inspect repository/organization Actions settings, policy, billing/usage and the run UI; restore job creation; then rerun the unchanged exact head or next verified head. Do not accept the owner item gate or add inventory movement until the integrity-verified resumable receipt and four same-SHA build receipts exist. No merge, deployment, production/customer-data write, dependency change or inventory movement occurred. Evidence: `docs/operations/evidence/HRB_W02_GITHUB_ACTIONS_STARTUP_FAILURE_20261022.json`.

## W02 acceptance-receipt integrity gate — 2026-10-22

PR79 code head `ea0201f3669100f1eae5171ee779a89f21cc2526` adds a fail-closed verifier for the resumable onboarding acceptance receipt. It checks exact schema/keys, same-SHA provenance, timestamps, fixed gate order and commands, fail-fast sequencing and the absence of unsupported acceptance, deployment, customer-data or command-output claims. Canonical CI runs the verifier with `if: always()` after the ordered runner and separately requires the receipt in the uploaded artifact; the verifier and tests are exported with both onboarding source candidates.

Exact-source tests passed 74/74: receipt integrity 17, CI contract 20, runner 6, acceptance manifest 11, license/export 11 and workflow startup 9. The canonical workflow validator passed 1/1, the onboarding CI contract validator passed, and syntax checks passed for 10 MJS files. An earlier 36/37 probe exposed that the verifier command path could mask deletion from artifact upload; the corrected contract requires an independent upload occurrence and the final aggregate supersedes that probe.

This remains source and synthetic-contract evidence. No Actions run or commit status exists for the code head, so frozen install, disposable PostgreSQL, TypeScript, application tests, build, real receipt verification, browser and camera are unexecuted. No dependency, production, customer-data, deployment, merge or inventory movement occurred. Evidence: `docs/operations/evidence/HRB_W02_ONBOARDING_ACCEPTANCE_RECEIPT_INTEGRITY_20261022.json`.

Next: inspect the next exact-final-head Actions run and require both the integrity-verified resumable receipt and four same-SHA build receipts before owner item acceptance.

## W02 resumable onboarding acceptance receipt — 2026-10-22

PR79 code head `cc2922557eed955925e335bc04c98b881f45eee8` adds one fail-fast source gate for the extracted registration/initial-setup package. It runs configuration/session/license contracts, scoped TypeScript, onboarding application/PostgreSQL tests, the scoped build and same-SHA manifest verification in a fixed order. It stops after the first failed gate and atomically writes `artifacts/onboarding-acceptance-result.json`; command output is not persisted, and the receipt always states `accepted=false`, `deployed=false` and `customerDataUsed=false`.

The canonical workflow now uploads the partial receipt with `if: always()` beside the four build receipts. The runner and its tests are exported with the standalone source candidate and exposed as `pnpm accept:onboarding`. Exact-source local receipts: runner 6/6, CI contract 17/17, manifest 11/11, license/export 10/10 and workflow startup 9/9; the live workflow-definition validator reports 1/1 startable. Seven MJS syntax checks passed. An earlier 43/44 probe exposed a negative fixture injecting a secret into the wrong job; after scoping it to onboarding, the complete 44/44 subset passed.

This is source-level evidence only. The final code head has no Actions run or commit status. Frozen install, disposable PostgreSQL, TypeScript project, application tests, build, real manifest, browser and camera remain unexecuted. PR79 remains unaccepted; no inventory movement, merge, deployment, production write, customer data, provider call or dependency change occurred.

Evidence: `docs/operations/evidence/HRB_W02_ONBOARDING_RESUMABLE_ACCEPTANCE_RECEIPT_20261022.json`.

Next: inspect the next exact-final-head Actions run, download the resumable receipt and four build receipts, and resume only from the recorded `failedGate`. Require every same-SHA gate before owner item acceptance.

## W02 onboarding acceptance-manifest integrity gate — 2026-10-22

PR79 code head `e2d5c3ba26aa180573b238ff3bc30851d35a9166` adds a fail-closed verifier for the generated onboarding `acceptance-manifest.json`. The existing acceptance job now runs it immediately after `build:onboarding` with `GITHUB_SHA`, and uploads the manifest plus client input, client package and server input receipts. The verifier checks same-SHA provenance, registration-only scope, safe relative paths, source/artifact SHA-256 readback, reviewed-package exclusion, the dedicated onboarding session boundary and the absence of unsupported runtime/acceptance claims. It and its test are exported with the standalone source candidate. Exact-source Node v24.19.0 execution passed 11/11 manifest contracts, 16/16 CI-definition contracts, 9/9 license/export contracts, the canonical workflow validator, 16/16 structural checks and syntax checks for 5/5 MJS files. One earlier 15/16 fixture probe had no acceptance value and was corrected before the full PASS. Evidence: `docs/operations/evidence/HRB_W02_ONBOARDING_ACCEPTANCE_MANIFEST_GATE_20261022.json`.

This is code and contract progress only. No exact-head Actions run or commit status exists, and no frozen install, generated build artifact, PostgreSQL, TypeScript, HTTP/browser/camera acceptance or deployment ran. No dependency or customer-data change occurred. Next: inspect one exact-final-head Actions job and its four uploaded receipts; do not accept the canonical item gate or add inventory movement until all same-SHA gates pass.

## W02 onboarding CI config/session execution gate — 2026-10-21

PR79 code head `b14fcb9debc68f0c7f0bcf39e7d69c5816d38f6d` closes a CI-definition gap: the existing onboarding acceptance job now runs `pnpm test:onboarding-config` after disposable PostgreSQL provisioning and before scoped TypeScript, onboarding/PostgreSQL tests and build. This schedules the nine configuration/license contracts and seven browser-session boundary contracts in the same acceptance job instead of leaving them declared but omitted. The verifier requires the step and exact order, and its command matcher now compares complete YAML run steps so `test:onboarding-config` cannot be confused with `test:onboarding`. Exact-source Node v24.19.0 execution passed 14/14 verifier tests, the canonical workflow validator, 11/11 structural checks and syntax checks for 2/2 MJS files. An earlier 11/14 probe exposed the substring-matcher defect and has no acceptance value; the final PASS supersedes it. Evidence: `docs/operations/evidence/HRB_W02_ONBOARDING_CI_CONFIG_SESSION_GATE_20261021.json`.

No Actions run or commit status exists for the exact code head. The sixteen contracts, frozen install, PostgreSQL, TypeScript, onboarding application tests, build and browser behavior remain unexecuted. No workflow was dispatched, and no deployment, production write, customer data or dependency change occurred. Next: require one exact-final-head Actions job with all five onboarding gates and inspect the generated acceptance manifest before accepting the canonical item gate or adding inventory movement.

## W03 isolated onboarding browser sessions — 2026-10-21

PR79 code head `240c42f1cfdf0e1adf8c51b5c9bdb87aa37fb51d` adds an onboarding-only browser-session namespace around the existing canonical authentication implementation. Every onboarding API route now drops bearer authorization and ignores the platform `app_session_id` cookie, maps only `hrb_onboarding_session` into the verifier, renames session set/clear responses, preserves non-session OAuth-state cookies, and caps the preview browser cookie at eight hours. The scoped version response states `ONBOARDING_PREVIEW_COOKIE_ONLY`; seven repeatable boundary contracts are included in both the repository and exported source candidate. Exact-head connector readback passed 25/25 structural assertions and three modified MJS files passed Node syntax checks. The seven contracts, scoped TypeScript, HTTP login/logout/OAuth behavior, build, two-tenant PostgreSQL and browser/provider acceptance have not run; this is a code boundary, not authentication or production acceptance. Evidence: `docs/operations/evidence/HRB_W03_ONBOARDING_SESSION_BOUNDARY_20261021.json` (blob `cfe78311f89b6c0c840ea25771e5ea3bb706151e`).

## W04 onboarding artifact package gate — 2026-10-21

PR79 code head `2733e4c2ce089b0dd861de3f8175eea891a09347` extends the prior source-only license boundary into the build input path. The dedicated Vite configuration now records package names actually represented by client bundle modules, including pnpm nested/scoped paths. The standalone build reads that inventory and fails closed if any of the four reviewed packages reaches the client artifact; the server external-package and exported-source guards remain. The exported source candidate now includes the license-scope contract and runs it with its repeatable configuration suite. Exact-head connector readback passed 15/15 structural assertions and Node syntax checks passed 2/2 for the modified MJS files. No dependency changed. The clean-checkout config suite, TypeScript, application tests, build, generated artifact inspection, asset inventory and PostgreSQL remain unexecuted; therefore this is code-gate progress, not artifact/runtime acceptance. Evidence: `docs/operations/evidence/HRB_W04_ONBOARDING_ARTIFACT_PACKAGE_GATE_20261021.json` (blob `d1c478babe2e03dde0d35a84b73f0a43a0630750`).

# Latest checkpoint: 2026-10-21 W04 canonical lock and license inventory (PARTIAL; RUNTIME BLOCKED)

W04 read the exact PR #79 package manifest, pnpm lock, npm lock and existing inventory generator without installing or updating dependencies. The canonical pnpm 9 lock contains 1,133 unique package components; the manifest has 101 direct dependencies (73 runtime, 28 development). The non-canonical package-lock has seven direct dependency drifts and its license metadata includes seven NOASSERTION records plus fourteen package-specific license-file references. The inventory generator was not executed because no isolated authorized executor is available, so runtime/container coverage and generated SPDX output remain unverified. Evidence: docs/operations/evidence/HRB_W04_COMPONENT_LOCK_INVENTORY_20261021.json. No application test, dependency change, production change or customer data.

# Latest checkpoint: 2026-10-21 hourly work orders and delivery readiness

Existing hourly HRB automation updated in place. Seven bounded work orders extend current onboarding/content tasks: isolated acceptance and real-login readiness, reusable library/SBOM inventory, merchant video production, simulated POS and sector-specific guidance. GitHub and n8n reads succeeded. Cursor/Slack controller is published but has zero live triggers; credentials/identity and transactional storage/continuation/outbox adapters remain unbound. No Cursor job or Slack message was sent. Prior code run 39308822284 still reports startup_failure; no new application/DB/device test, production deployment or customer-data change. See checkpoints/2026-10-21-hourly-work-orders.md and evidence/HRB_HOURLY_WORKORDERS_20261021.json. Documentation and scheduling are not runtime acceptance.

# Latest checkpoint: 2026-10-19 exact tenant receipt readback (NOT ACCEPTED)

PR79 replaces bounded-list reconciliation for the resumed local item-draft receipt with one exact `requestId` lookup scoped by the signed-in tenant and tenant-admin gate. The query selects no raw identifier or identifier hash, maps only known prefill states, approved item-draft colors and canonical `inventory-item:<id>` references, and returns null for a foreign or corrupt row. The onboarding client now reconciles the local receipt only against that exact result and refreshes it after owner review or canonical item creation; the 100-row owner queue remains a separate review surface. Five pure receipt-mapping contracts and twelve remote structural checks pass at code `06ecdb94416ec110c948912e972459797ae8628a`. The PostgreSQL HTTP case now asserts exact same-tenant readback, foreign-tenant null, and post-creation result-reference readback, but it has not run. Exact code-head Actions run 39308822284 later appeared and ended `startup_failure` with zero jobs; it executed no PostgreSQL, TypeScript/build, onboarding or browser step. PostgreSQL, TypeScript/build and browser/TRPC acceptance remain unverified. No inventory movement, accounting entry, deployment or customer-data access. See checkpoints/2026-10-19-onboarding-exact-receipt-readback.md.

# Latest checkpoint: 2026-10-19 local/server item-draft receipt reconciliation (NOT ACCEPTED)

PR79 no longer presents a resumed localStorage receipt as server-verified by itself. The isolated onboarding UI reconciles it with the existing tenant-admin review-safe server list: request ID, identifier type, item name and approved label color must match before the server status/result reference is persisted as verified. A conflict clears the stale local receipt; absence from the bounded 100-row list remains unverified rather than deleted or re-requested. Exact confirmation fields are included in storage readback, and malformed persisted receipts are discarded. The combined material-change contract passes 18/18 at code `8fc4de070ee34f98bc7b953424858ef8ff040b4d`. Exact-head Actions run 39299283209 ended `startup_failure` with zero jobs, so PostgreSQL, TypeScript/build and browser integration remain unverified. No new server route/table, inventory movement, deployment or customer-data change. See checkpoints/2026-10-19-onboarding-server-receipt-reconciliation.md.

# Latest checkpoint: 2026-10-19 bounded local camera/image scan candidate (NOT ACCEPTED)

PR79 extends the existing onboarding scanner rather than adding a second engine: camera candidates require two consecutive identical local reads, while an explicit local JPEG/PNG/WebP image up to 12MB can be decoded without upload. Unsupported detector formats, oversized/empty images, duplicate results and changed camera candidates fail closed; QR content remains opaque and no GS1 date/lot inference is added. The combined local draft/scan policy contract passes 13/13 at code `877a682034b69d3d743dd3f3d1c9dfd1173783c0`. Exact-head Actions run 39291675183 ended `startup_failure` with zero jobs, so TypeScript/build, browser decoding, physical-camera accuracy and PostgreSQL acceptance remain unverified. No image/video upload, inventory movement, deployment or customer-data change. See checkpoints/2026-10-19-onboarding-camera-image-scan.md.

# Latest checkpoint: 2026-10-19 verified resumable onboarding draft save and selected-item preview (NOT ACCEPTED)

PR79 now updates one tenant/user-scoped local scan draft instead of creating a new local identity on each save. Every save carries a monotonic revision, is read back and compared before success is shown, preserves a server receipt only when the draft contents are unchanged, and clears that receipt after an edit. The selected saved item is previewed with its approved label color and confirmation state; same-key changes from another tab refresh the preview. Seven pure contracts pass at code `66ae017364395ab6b18ba5f1a89d755b404cab2d`. Exact-head Actions run 39283024625 ended `startup_failure` with zero jobs, so PostgreSQL, frozen-lock typecheck/build, browser storage/HMR and physical camera acceptance remain unverified. No inventory movement, accounting effect, deployment or customer-data change. See checkpoints/2026-10-19-onboarding-draft-readback-preview.md.

# Latest checkpoint: 2026-10-19 tax-liability posted-ledger read view (NOT ACCEPTED)

PR79 replaces the TaxZakat placeholder and false backend-connected claim with a tenant-scoped read of explicitly classified tax-liability accounts and posted-journal balances. Names and generic liability categories do not qualify; malformed balances remain unknown. Four pure contracts pass and exact blob readback matches 135141de3a35370e3238c1e889f12f799cb6df86. Exact-head Actions run 39260515095 ended startup_failure with zero jobs. VAT input/output reconciliation, returns, zakat calculation, PostgreSQL acceptance and typecheck/build remain unverified. No ZATCA transmission, legal-file edit, deployment or customer-data change. See checkpoints/2026-10-19-accounting-tax-ledger-read-view.md.

# Latest checkpoint: 2026-10-19 fixed-asset posted-ledger read view (NOT ACCEPTED)

PR79 replaces the FixedAssets placeholder and false backend-connected claim with a tenant-scoped read of explicitly classified fixed-asset accounts and posted-journal balances. Names and generic asset categories do not qualify; malformed balances remain unknown. Four pure contracts pass and exact blob readback matches f133ca5c2d1d640c5243e025cdf36631d98458f5. Exact-head Actions run 39250174303 ended startup_failure with zero jobs. Individual asset register, depreciation schedule, PostgreSQL acceptance and typecheck/build remain unverified. No deployment or customer-data change. See checkpoints/2026-10-19-accounting-fixed-asset-read-view.md.

# Latest checkpoint: 2026-10-19 supplier payable currency-truth read fix (NOT ACCEPTED)

PR79 now carries the stored purchase-request currency into the tenant-scoped supplier payment read. The Payables page no longer labels every amount as SAR and no longer turns missing or malformed amounts into zero. Four pure contracts pass and exact blob readback matches commit ece94fbb1d2c2e369dc76b4dd2a59c7610b95798. Exact-head Actions run 39241532190 ended startup_failure with zero jobs; PostgreSQL, typecheck/build and complete AP aging/settlement remain unverified. No payment, bank/ZATCA connection, deployment or customer-data change. See checkpoints/2026-10-19-accounting-payable-currency-truth.md.

# Latest checkpoint: 2026-10-19 verified accounting bank read view (NOT ACCEPTED)

PR79 replaces the misleading BankAccounts placeholder with a real read-only view over tenant-scoped accounting.getAccounts asset data. Only accounts explicitly categorized as bank/cash are displayed, and balances come from posted journal lines. Missing, blank, boolean or malformed balances remain unknown instead of becoming zero. The screen states that bank statement ingestion and reconciliation are not connected. Four pure contracts pass. Exact code-head Actions run 39235646328 ended startup_failure with path BuildFailed and zero jobs; TypeScript/build remain unverified. No schema, connector, deployment or customer-data change. See checkpoints/2026-10-19-accounting-bank-read-view.md.

# Latest checkpoint: 2026-10-19 approved draft to exactly-once inventory item candidate (NOT ACCEPTED)

PR79 now consumes one owner-approved scanned-item draft into the canonical tenant inventory through the existing legal-data-admission and inventory-module gate. The owner supplies the SKU; the item starts at zero quantity and zero prices. The existing prefill `result_reference` is the durable receipt: the same request/SKU reuses the item, while a changed SKU, malformed/missing receipt readback, or another tenant fails closed. No stock movement or accounting entry is created. Five pure contract tests pass; the expanded concurrent two-tenant PostgreSQL case is present but not executed. Exact code-head Actions run 39227778241 ended startup_failure before any job. No production or customer-data change. See checkpoints/2026-10-19-onboarding-approved-item-creation.md.

# Latest checkpoint: 2026-10-19 owner review for scanned item drafts (NOT ACCEPTED)

PR79 now contains a tenant-admin review queue and one transactional approve/reject decision for the existing scan item draft. Raw identifiers and hashes are not returned. A repeated equal terminal decision is reused without a second audit; a conflicting terminal decision fails closed. The isolated UI exposes both decisions and explicitly creates no inventory, stock, or accounting effect. Four pure transition tests pass; the expanded two-tenant PostgreSQL cases are present but not executed. Exact code-head Actions run 39221738380 ended startup_failure before any job. Canonical item creation remains blocked until SKU mapping and exactly-once request provenance are defined and database-tested. No production or customer-data change. See checkpoints/2026-10-19-onboarding-owner-item-review.md.

# Latest checkpoint: 2026-10-19 scan-to-item draft candidate (NOT ACCEPTED)

Existing PR79 now requires a tenant/user-scoped resumable local item draft before one atomic server confirmation. The existing prefill request and audit transaction store the proposed item name and approved label color without a new table; identical retries reuse one request and conflicting active drafts fail closed. Four isolated draft contracts pass. PostgreSQL acceptance cases were updated but not executed; GitHub Actions 39215156539 stopped at startup_failure before a job. GS1 Digital Link 1.7.0 is preserved as opaque QR input without AI/expiry inference. No Embedded Signup implementation/version was found, so the Meta v2 deprecation does not yet prove HRB impact. No deployment or real-data access. See checkpoints/2026-10-19-onboarding-scan-item-draft.md.

# Latest checkpoint: 2026-10-19 isolated development preview candidate (NOT ACCEPTED)

Scope now requested by the owner: smart registration/initial setup AND daily operations only; the daily-operation extraction is still pending, not mounted by this change. Existing PR79 resumed. Added a same-origin Vite middleware dev entry, fixed custom-port default-origin mismatch, and explicitly included development/HTML files in the source export. Seven configuration tests, 17 HTTP checks, scoped TypeScript and standalone build pass locally. Six PostgreSQL tests skipped. Live development launch blocked by tsx IPC EPERM; physical camera, external providers, frozen-lock CI and transfer remain unverified. Existing hourly automation updated without duplication. No production change or completed transfer. See checkpoints/2026-10-19-onboarding-live-preview-candidate.md.

# Latest checkpoint: 2026-10-18 isolated onboarding candidate (NOT ACCEPTED)

Independent onboarding UI/API runtime and build inventory implemented. Build, scoped TypeScript and 17 loopback HTTP checks pass; four PostgreSQL/session tests remain skipped locally. No publication or transfer. See checkpoints/2026-10-18-phase1-isolation-candidate.md.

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



## Receivables due-date truth — local code gate — 2026-10-19

- Code head `5fe921f23cf0a3f541ac5c169484c3f4d6b38f4e` removes the false fallback from a missing invoice due date to its creation date. Undated invoices remain in an explicit `unknown` aging bucket.
- Strict amount parsing preserves verified zero and keeps missing or malformed values unknown; an unverified row no longer produces a falsely complete aggregate.
- Local isolated contract: **5/5 PASS**. Exact GitHub readback matched all five changed code blobs.
- GitHub Actions `39269034970` ended `startup_failure` with zero jobs. PostgreSQL, exact-head typecheck and build remain unexecuted.
- Currency remains a blocked contract: invoices have no currency column while payments do. No conversion or multi-currency accuracy is claimed.
- No production deployment, customer-data access, payment, external message or government connection occurred.


## Onboarding PostgreSQL CI gate — 2026-10-19

- PR #78 CI head `ab791628ca1d5c5a7c279686a7a0842dc56b0296` and PR #79 CI head `6749bfc94cfaa13349e760a3853558cfdb2c485e` add one explicit disposable PostgreSQL 16 acceptance job for the existing registration → resumable draft → owner review → canonical item receipt path.
- The gate runs frozen install, schema provisioning, `check:onboarding`, the nine-case onboarding suite, and `build:onboarding`; it has no secret, SSH, deploy, customer-data, or external-send step.
- Local static proof: 6/6 CI-contract tests and 13/13 workflow-definition validations pass. This proves the gate definition, not the database behavior.
- Run `39274818088` remained `BuildFailed/startup_failure` with zero jobs and used the old PR #79 base snapshot; a post-base synchronization run is required before PostgreSQL acceptance can be claimed.
- No production deployment or inventory movement occurred.

- A branch-restricted push trigger was added at code head `678a027d23f2b5b20605f5c670ca26961b8778ab`; the CI contract is now 7/7 PASS locally.
- Exact push run `39275573463` still ended `BuildFailed/startup_failure` with zero jobs. This is definitive evidence that no runner or PostgreSQL acceptance command started; the remaining blocker is GitHub Actions startup outside the job definition.


## W04 package-level license exceptions — 2026-10-21

- Exact-source base `2758a33a9287502563f65fac857ac373c3f3e4a1` expands the existing lock inventory into 21 package-level exceptions: 7 `NOASSERTION` and 14 `SEE LICENSE IN LICENSE.md`.
- The 14 deferred texts are one direct runtime dependency (`@n8n/chat@1.40.3`) plus its n8n dependency chain. Lock metadata is not treated as license approval.
- Three development exceptions are the Builder JSX-location plugin and its internal package plus the declared Manus runtime plugin. Exact `vite.config.ts` readback proves only the Builder plugin is imported/enabled.
- Four runtime/transitive `NOASSERTION` records are `khroma` through Mermaid and `ssh2 → cpu-features → buildcheck` through `n8n-workflow`; installation does not prove runtime reachability.
- Structural readback: 21/21 entries, reverse dependency parents, and direct scopes reproduced from `package-lock.json`. Application/runtime/license-text tests: 0. No dependency, customer data, production, deployment, or external-send change.
- Evidence: `docs/operations/evidence/HRB_W04_LICENSE_EXCEPTIONS_20261021.json` (blob `a88f34bbb035f1556476e796af10518f79fdbd3a`). Status: `LICENSE_EXCEPTION_INDEX_COMPLETE_APPROVAL_BLOCKED`.
- Next: run the existing exact-head `asset:inventory` in an isolated authorized workspace, hash installed license texts, prove reachability/necessity, then compare a source-native alternative before any approval/replacement/removal.

## W04 exact upstream license verification — 2026-10-21

- Work order: `W04`; attempt: `W04-UPSTREAM-LICENSE-VERIFY-B52E23C6`.
- Exact official upstream sources resolve 18/21 lockfile license exceptions: 13 `LicenseRef-n8n-sustainable-use`, one Apache-2.0, and four MIT. Three development packages remain unresolved because no first-party source was verified.
- The exact HRB source disables tenant conversational chat in favor of governed service actions; `@n8n/chat@1.40.3` and its n8n chain are therefore a removal candidate, not removed or approved. Customer-facing commercial compatibility requires owner/legal review of the Sustainable Use License.
- Evidence: `docs/operations/evidence/HRB_W04_UPSTREAM_LICENSE_VERIFICATION_20261021.json` (blob `90a94bf5ca8175a879bb63eb49731a457c514b7b`).
- Verification in this attempt is source/license structural review only: 0 application tests, 0 runtime tests, 0 dependency changes, 0 production/customer-data writes.
- Next: run exact-head isolated `pnpm asset:inventory` with installed-artifact hashes and reachability; if unused, prepare a dedicated dependency-removal candidate with frozen install, typecheck, build and scoped UI contracts.

## W04 onboarding license scope boundary — 2026-10-21

- Attempt `W04-ONBOARDING-LICENSE-SCOPE-9CAA156D` traces the exact-head dependency boundary for the standalone registration/initial-setup artifact.
- The dedicated `vite.onboarding.config.ts`, `build-onboarding.mjs` source export and onboarding runtime lock name none of the three unresolved platform development packages or `@n8n/chat`. This is source-scope evidence only; the build artifact has not executed.
- Root-platform status remains separate: Builder JSX location tooling is reachable from the root Vite config; `vite-plugin-manus-runtime` is declared with no exact-head primary-config import; `@n8n/chat` remains a not-removed candidate. No package is approved by this finding.
- Evidence: `docs/operations/evidence/HRB_W04_ONBOARDING_LICENSE_SCOPE_20261021.json` (blob `f77eccd31faa6ebfa40e384d21451422cf66a98c`).
- Verification: 9 exact-head source blobs and 6 upstream searches; 0 application/runtime/build tests, 0 dependency changes, 0 production/customer-data writes.
- Next: execute exact-head `build:onboarding` and `asset:inventory`; inspect the generated acceptance manifest and client/server input lists before treating the four components as absent from the deliverable.

## W04 fail-closed onboarding license gate — 2026-10-21

- Code head `c62fab2b0d62ad0650de106307aa6bc720ef7b32` adds a fail-closed build gate for `@builder.io/jsx-loc-internals`, `@builder.io/vite-plugin-jsx-loc`, `@n8n/chat` and `vite-plugin-manus-runtime` inside the standalone onboarding artifact boundary.
- The build now rejects those names if they reach runtime or exported source dependencies and records the pending exclusion status in its acceptance manifest. Six Node contracts are wired into `test:onboarding-config`.
- Connector structural verification passed 22/22 and the test file passed Node syntax check (exit 0). These are not an executed onboarding build, PostgreSQL acceptance, TypeScript, browser or physical-camera receipt.
- Evidence: `docs/operations/evidence/HRB_W04_ONBOARDING_LICENSE_GATE_20261021.json` (blob `e7171a3f37a736e2f8a098d264205d759ce95511`).
- No dependency was approved, removed, installed or updated; no production/customer-data write occurred.
- Next: run the exact-head config contract, check, onboarding tests, build and asset inventory on a clean isolated checkout, then inspect the generated manifests before accepting the boundary.


## W03 dedicated onboarding session secret — 2026-10-21

- Attempt `W03-ONBOARDING-SESSION-SECRET-460089A4` closes the remaining signing-key boundary after the dedicated `hrb_onboarding_session` cookie work.
- `server/onboarding/config.ts` now requires `ONBOARDING_SESSION_SECRET` (minimum 32 characters) and fails closed if it equals an ambient platform `JWT_SECRET`.
- Production and development onboarding entrypoints assign that dedicated secret before dynamically importing the canonical application/authentication modules. The API version and build manifest expose only the boundary status, never the secret.
- Evidence: `docs/operations/evidence/HRB_W03_ONBOARDING_SESSION_SECRET_BOUNDARY_20261021.json`; code head `ab1de90e8677fe67a8df346a067ec55b712d226e`.
- Verification performed: 29/29 connector structural checks and Node syntax checks for 3/3 MJS files. Nine config contracts plus seven cookie contracts are declared but were not executed; TypeScript, HTTP, build, browser and PostgreSQL were not executed.
- Exact code head had zero workflow runs and zero commit statuses. PR #79 remained open, Draft and unmerged. No dependency, deployment, production, provider or customer-data change occurred.
- Next: provide distinct synthetic platform/onboarding secrets in the isolated executor and run `test:onboarding-config`, `check:onboarding`, `test:onboarding` and `build:onboarding`; inspect API/version, the generated acceptance manifest and login/logout/OAuth cookies before acceptance.


## W02 onboarding CI session-input gate — 2026-10-21

- Attempt `W02-ONBOARDING-CI-SECRET-ISOLATION-2E7FF6C2` aligns the existing canonical acceptance job with the W03 signing boundary; no second workflow was created or run.
- The onboarding job now exposes the same disposable PostgreSQL test database through both `DATABASE_URL` and `ONBOARDING_DATABASE_URL`, while using distinct `ci-only-synthetic-` values for platform `JWT_SECRET` and `ONBOARDING_SESSION_SECRET`.
- The source verifier rejects a missing dedicated database URL, either missing signing input, a short key, key reuse, a non-synthetic static key, repository-secret references, command-order drift and external/deploy commands.
- Exact-source execution on Node v24.19.0: 13/13 CI-contract tests passed; the canonical workflow validator passed; 17/17 connector structural checks and 2/2 MJS syntax checks passed.
- Evidence: `docs/operations/evidence/HRB_W02_ONBOARDING_CI_SECRET_ISOLATION_20261021.json`; code head `cf2b159ce2fb8b3b5f0accd5c9962b4de90e6409`.
- GitHub Actions and commit statuses on the exact code head remained zero. Frozen install, PostgreSQL, TypeScript, onboarding application tests and build were not executed; PR #79 remained open, Draft and unmerged.
- Next: inspect an actual exact-head Actions job and its uploaded acceptance manifest. Do not accept the feature or create inventory movement until the full same-SHA gate passes.


## W04 SBOM license truth gate — 2026-10-24

- Code head `b0cf78e010094a3ba5385e6c027d83aeb3a7f2bd` changes the existing `asset:inventory` generator; it does not create a second inventory engine or update dependencies.
- The canonical pnpm lock contains 1,133 components. Exact name/version joining to the alternate npm lock yields 895 lock declarations and 238 preserved `NOASSERTION` records: 223 unmatched exact versions plus 15 license-file references.
- License-file wording is no longer emitted as an SPDX license expression. Every unresolved component is recorded deterministically with name, version, purl, source value and reason.
- Local isolated Node contracts: **7/7 PASS** on Node v24.22.1. Exact GitHub source/evidence readback: **8/8 PASS**.
- Evidence: `docs/operations/evidence/HRB_W04_SBOM_LICENSE_TRUTH_20261024.json` (blob `19695378cee3c8a17cdd511400995b8a33c7192b`).
- Limit: frozen install, installed license-text hashing, full `pnpm asset:inventory`, application/build/runtime, PostgreSQL, browser and camera were not executed. No license or component is approved by this source gate.
- Exact code-head Actions run `40110014648` ended `startup_failure` before job creation with 0 jobs and 0 check-runs; it executed none of the tests above and does not change their local-only scope.
- Next: run `pnpm test:asset-inventory` and `pnpm asset:inventory` on an authorized exact-head isolated checkout, then review all 238 exceptions before adoption/removal decisions.
- No deployment, merge, production/customer-data write, dependency change or external send occurred.

## W05 CP-03 durable content jobs — 2026-10-24

- Code head `b49d916b022bf18d142dc84c47e1465385afaf4f` adds the CP-03 persistence foundation to the existing nine-stage content pipeline: tenant-scoped jobs, stage attempts, bounded leases/heartbeats, expired-lease recovery, append-only events, costs/results and a durable owner-approval receipt before `PUBLISH_DRAFT`.
- The additive PostgreSQL migration creates `content_jobs`, `content_stage_runs` and `content_job_events`; Drizzle generation includes the new schema. No provider call, publication endpoint, dependency, second engine or production data path was added.
- Local isolated Node contracts: **38/38 PASS** on Node v24.22.1. Exact GitHub source readback: **7/7 PASS**.
- Evidence: `docs/operations/evidence/HRB_W05_CP03_DURABLE_JOBS_20261024.json` (blob `43049d1eb98b15206fc76bceb34f38f4b1881d3a`).
- Limit: disposable PostgreSQL, frozen install, TypeScript, build, runtime/restart and actual video rendering were not executed. No video file, publish event or deployment exists.
- n8n recording was not attempted because project preference read still fails with transient MCP `-32603`; duplicate status is therefore unknown.
- Next: run exact-SHA isolated PostgreSQL acceptance for replay/conflict, lease expiry/reclaim, two-tenant isolation and durable approval readback, then connect the already-defined render stages.

## W05 CP-03 live PostgreSQL gate — 2026-10-24

- Code head `d402029ce47bba3b0ad4df9e08f095b23fdb390d` extends the existing canonical CI; no second workflow or dependency was created.
- The new disposable-PostgreSQL integration gate declares 11 sequential cases covering job/stage replay and conflict, two-tenant isolation, foreign claim denial, heartbeat and active-lease rejection, expired-lease restart recovery, the visual/voice parallel dependency, all nine stages, durable owner approval, exact cost/state readback and append-only events.
- The package scripts fail closed when `DATABASE_URL` is absent. The existing `quality` job runs source contracts and then the live PostgreSQL gate after the existing full-schema provision step.
- Local source/structure contracts: **39/39 PASS** on Node v24.22.1. Exact GitHub source readback: **4/4 PASS**.
- Exact-head Actions run [40118885603](https://github.com/halavhrb-core/hrb-engine/actions/runs/40118885603) ended `startup_failure` before job creation: **0 jobs, 0 check-runs**. Therefore none of the 11 live cases, frozen install, TypeScript or build executed.
- Evidence: `docs/operations/evidence/HRB_W05_CP03_POSTGRESQL_ACCEPTANCE_GATE_20261024.json` (blob `0d2c67c154cd4acc86c096cb8b3351511715b184`).
- n8n preference and table reads still fail with transient MCP `-32603`; no unverified or duplicate row was inserted.
- Next: restore Actions job creation and rerun this exact SHA; do not connect rendering/export or claim a generated video until the PostgreSQL receipt passes.


## 2026-10-24 — W06 cashier/payment simulation source gate

- PR79 code head: `f9e3466c42643be9d47b58d1152bdf7bdda4ac71`.
- Reused the existing retail/POS and cashier-scope path; no parallel cashier engine or payment provider was introduced.
- Added a durable simulation-only attempt/event/receipt model with tenant-scoped idempotency, callback deduplication, terminal-state conflict protection, UNKNOWN timeout/disconnect state, late-result resolution, one completed receipt per tenant/order, restart readback and append-only event evidence.
- Local contracts: **24/24 PASS**. Exact GitHub readback: **10/10 PASS**.
- The 11-case PostgreSQL gate is wired into the existing canonical CI. Exact-head Actions run [40124029010](https://github.com/halavhrb-core/hrb-engine/actions/runs/40124029010) ended `startup_failure` before job creation (0 jobs; 0 check runs), so PostgreSQL/typecheck/build/runtime remain unexecuted.
- This is a simulation boundary only: no money collection, Mada/provider connection, card/PIN storage, invoice, inventory movement, customer-data write, deployment or merge.
- Evidence: `docs/operations/evidence/HRB_W06_PAYMENT_SIMULATION_GATE_20261024.json`.
- Next: owner restores Actions job creation; rerun exact code SHA, then connect to cashier UI only after PostgreSQL/typecheck/build receipts and the preceding onboarding/product acceptance boundary.


## W06 payment simulation concurrency closure — 2026-10-24

- Code head `32898e639d47faaa2f21ba34983a7e554f851970` closes the same-key concurrent-start race with transaction-scoped PostgreSQL advisory locks scoped by tenant and purpose. Concurrent retries can now replay one attempt instead of surfacing a raw unique-constraint failure.
- Receipt issuance now writes one `RECEIPT_ISSUED` event into the existing append-only ledger. The existing one-receipt-per-attempt and one-receipt-per-tenant/order constraints remain.
- The live PostgreSQL gate now declares **14 sequential cases**, including 12 concurrent starts, a changed-payload race, 8 duplicate callbacks and 8 duplicate receipt requests.
- Local pure/source contracts: **26/26 PASS**; exact GitHub readback: **4/4 changed files PASS**.
- Exact-code Actions run [40127831863](https://github.com/halavhrb-core/hrb-engine/actions/runs/40127831863) ended `startup_failure` before job creation (**0 jobs, 0 check-runs**). PostgreSQL concurrency, TypeScript and build therefore remain unexecuted.
- Evidence: `docs/operations/evidence/HRB_W06_PAYMENT_SIMULATION_CONCURRENCY_GATE_20261024.json`.
- Boundary: simulation only; no money collection, card/PIN data, provider/ECR connection, invoice, inventory movement, customer data, deployment or merge.
- Next: restore Actions job creation and execute the 14 cases on exact SHA `32898e639d47faaa2f21ba34983a7e554f851970` before any cashier UI or physical terminal connection.


## W03 payment simulation runtime boundary — 2026-10-25

- Code head `1b1602f5dcfe371aad2e98891f38eabc5fa3645c` separates the W06 API from customer runtime: production is always denied, `HRB_PAYMENT_SIMULATION_ENV=isolated_test` is required, and `DATABASE_URL` must point to a loopback PostgreSQL database whose name is explicitly synthetic/test/acceptance.
- A canonical signed tenant session remains necessary but is no longer sufficient. The authenticated tenant and actor must exactly match server-side `HRB_PAYMENT_SIMULATION_TENANT_ID` and `HRB_PAYMENT_SIMULATION_ACTOR_OPEN_ID`, followed by the existing cashier/owner terminal scope check.
- The simulation route now uses the tenant boundary instead of customer Legal Data Admission because customer-data approval is not authority to run a simulation. Store access remains unreachable unless the synthetic runtime gate passes.
- All four operations—start, result, receipt and readback—require explicit `SIMULATION` mode. Tenant identity is never accepted from request input.
- Local pure/source contracts: **31/31 PASS**. Exact GitHub changed-file readback: **4/4 PASS**.
- Exact-code Actions run [40171477081](https://github.com/halavhrb-core/hrb-engine/actions/runs/40171477081) ended `startup_failure` before job creation (**0 jobs, 0 check-runs**); HTTP runtime, PostgreSQL, TypeScript and build remain unexecuted.
- Evidence: `docs/operations/evidence/HRB_W03_PAYMENT_SIMULATION_RUNTIME_BOUNDARY_20261025.json`.
- n8n preferences remain unreadable with transient MCP `-32603`; no table row was inserted.
- Next: restore Actions job creation and run the production-deny/customer-deny/synthetic-allow HTTP matrix plus all 14 PostgreSQL cases on exact SHA `1b1602f5dcfe371aad2e98891f38eabc5fa3645c` before UI/ECR work.


## W07 resumable sector guidance metrics — 2026-10-25

- Code head `086afd90e61694e37f46d395a1d68136baa68b4e` adds three bounded paths under the existing `sectorTemplateSetup.guidance` namespace: grocery/retail, parts/workshop, and an existing-store e-commerce channel overlay. Each path has exactly one customer message, one CTA, one first task and the fixed ladder simulation → daily operation → authorized integration → delegated automation.
- E-commerce is not a new sector or store. Salla/Zid/provider connections remain disabled. Each video entry is `BRIEF_ONLY` with no asset reference; no playable video or publication is claimed.
- First-task attempts are tenant/actor scoped and replay safe. Explicit start, resume, error and completion operations persist measured completion, elapsed duration, error count, resume count and resume success; unfinished duration remains null. Events are append-only and no invoice, order, inventory movement or external call is made.
- Local pure/source contracts: **20/20 PASS**. Exact GitHub changed-file readback: **10/10 PASS**. Eight disposable PostgreSQL cases are declared for replay/conflict, two-tenant isolation, idempotent resume/error, completion metrics, foreign access and event immutability.
- Exact-code Actions run [40175175687](https://github.com/halavhrb-core/hrb-engine/actions/runs/40175175687) ended `startup_failure` before job creation (**0 jobs, 0 check-runs**); PostgreSQL, tRPC runtime, TypeScript and build remain unexecuted.
- Evidence: `docs/operations/evidence/HRB_W07_SECTOR_GUIDANCE_METRICS_20261025.json`. n8n preference/table reads remain blocked by transient MCP `-32603`; no row was inserted.
- Next: restore Actions job creation and rerun exact SHA `086afd90e61694e37f46d395a1d68136baa68b4e`; require W07 PostgreSQL, TypeScript and build receipts before exposing the measured guidance in customer UI.



## W01 fixed execution-truth vocabulary across W05/W06/W07 — 2026-10-26

- Code head `2ce1892e8c6f3327bce0e1d1c90be85386e530df` adds one shared fail-closed dictionary for **أمر / محاولة / إيصال / محاكاة / مفعل / متصل / مختبر / منشور**. Every term carries an explicit Arabic non-proof boundary; missing evidence stays false rather than becoming a promoted status.
- W05 local video receipts are now contract V3 and require an explicit `SYNTHETIC` or `AUTHORIZED_LOCAL` mode. A local render receipt proves an attempt and file result only; it does not prove a connector, publication or deployment. W06 payment-simulation readback and W07 guidance readback return the same dictionary with `simulation=true` and no publication claim.
- Local dependency-free source contracts: **69/69 PASS**. Actual disposable FFmpeg/ffprobe render/replay/path/tamper acceptance: **4/4 PASS**. The synthetic video was 4 seconds / 35,785 bytes / SHA-256 `82b827e2156c34c672c9d60f74fcbb31b63658094b018bbfb595ff3b8c9a78e7`; the authorized-local narrated video was 3 seconds / 53,921 bytes / SHA-256 `4dabaf1cfcfb92625c7adc78a7282f1a2bf8b755a0428e370f533b4dfffafb86`. Temporary artifacts were removed after verification.
- Exact GitHub source readback: **9/9 PASS**. The canonical W05 command now runs the dictionary test before renderer acceptance; no dependency, table, migration, connector, workflow, customer record or production path was added.
- Acceptance remains blocked: exact code head has **0 Actions runs and 0 commit statuses**. W05/W06/W07 disposable PostgreSQL gates executed **0/11, 0/16 and 0/10**; TypeScript, build and authenticated HTTP/browser readback did not execute. The n8n project/table connector returned transient `-32603`, so no duplicate-unsafe evidence row was inserted.
- Cursor delivery remains **READY_NOT_DELIVERED**: the exact commands and acceptance boundaries are saved in the evidence/checkpoint, but Slack/Cursor identity, credentials and delivery receipt remain unbound.
- Evidence: `docs/operations/evidence/HRB_W01_EXECUTION_TRUTH_VOCABULARY_20261026.json`.
- Next: restore GitHub Actions job creation and run the dictionary, W05 renderer, all 37 existing PostgreSQL cases, TypeScript and build on exact SHA `2ce1892e8c6f3327bce0e1d1c90be85386e530df`; then require authenticated W06/W07 readback before client wiring. No deployment or merge.


## W05 product data to reviewed local video/export package — 2026-10-26

- Code head `4dc1d6553f0c329a363ea1822cd178c15c97b88d` extends the existing W05 renderer; it does not add a second media engine. The local path now accepts a product reference, Arabic name/benefit/call-to-action and 2–6 workspace-confined images, each with a permission-evidence reference.
- Permission references are represented in the storyboard only by SHA-256. The package deterministically produces an Arabic script, scene storyboard, playable 720×1280 H.264/AAC MP4, JPEG preview, offline Arabic review page and tamper-evident package receipt.
- Export remains fail closed. The initial state is `BLOCKED_OWNER_REVIEW / NOT_PUBLISHED`. A separate exact-hash local review receipt is required before creating a replay-safe `READY_FOR_MANUAL_LOCAL_EXPORT` manifest; that manifest performs no upload, provider call or publication.
- New product-package cases: **5/5 PASS**. Combined dictionary/renderer/product-package acceptance: **16/16 PASS**. The generated disposable product video is 2 seconds / 50,685 bytes / SHA-256 `18f3e274173aa76c017649d2f7abf99f11c239be4c9fd59d8d751b70a3dbdfac`; script SHA-256 `10fcee70321b24132c209ab649967023b80e1f6b94d8b4325e3534bacaca70bb`; storyboard SHA-256 `e1b0da69d66f2e145e1f95dc6552ed7083f75fabd097a13bba6a2c8ca853b86e`. Temporary artifacts were removed after verification.
- Exact GitHub source readback: **3/3 PASS**. The existing canonical W05 test command now includes the package cases. No dependency, table, migration, connector, workflow, customer record or production route was added.
- Acceptance remains blocked: exact code head has **0 Actions runs / 0 statuses**; the existing CP-03 PostgreSQL gate executed **0/11**; TypeScript, build, server-backed owner identity and browser review remain unexecuted. The synthetic local review receipt is not a real owner approval or customer export.
- n8n preference/spec/result/table reads still returned transient `-32603`; no row was inserted without duplicate verification. Cursor commands are saved as `READY_NOT_DELIVERED` because identity, credentials and a delivery receipt remain unbound.
- Evidence: `docs/operations/evidence/HRB_W05_PRODUCT_VIDEO_PACKAGE_20261026.json`.
- Next: restore Actions job creation; run `pnpm test:content-product-video-package`, all 11 CP-03 PostgreSQL cases, TypeScript and build on exact SHA `4dc1d6553f0c329a363ea1822cd178c15c97b88d`; after database acceptance require a server-authenticated owner review receipt before connecting CP-03 or exporting customer media. No deployment or merge.
