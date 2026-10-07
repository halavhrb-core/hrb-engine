# Local content integration — candidate

Existing /sectors/ai page has a text/file workbench and artifact-to-proofread action. Existing chat/aiBusinessServices router now includes admitted enterprise proofread/prepareMedia. Server-derived tenant, legal admission and ai_services_prepare permission run before calls. No input can choose a tenant/host/URL. Existing audit append path records only digest, size and correlation. No new tables or external AI consent are used for these local operations.

LanguageTool fixed loopback 18010 checks ar/en-US; image/video worker loopback 18120 returns downloadable WebP/MP4 from actual uploaded bytes. Images JPEG/PNG/WebP only, 20M pixel guard, maximum 1080x1080 fit by UI; video MP4 only, 30-second maximum, bounded scaling and file/pipe protocols. Inputs <=5MiB; output bounded, CPU/memory/concurrency/timeouts enforced. Transient worker files are removed after each video request.

TypeScript PASS; focused 12/12 PASS; source regression 912 PASS with 151 DB skips, explicitly pending complete canonical PostgreSQL gate. New DB tests cover anonymous/RBAC denial, legal admission, exact tenant audit, spoofed tenant rejection and real byte-signature image/video output when HRB_LOCAL_TOOLS_E2E=true. Canonical deployment will set this flag during tests. No production customer data is used in tests.

Both n8n account connectors again returned -32603 Internal error. No publication or camera link is claimed. go2rtc remains empty; do not map global stream names to tenants or leak RTSP URLs to the browser. PostgreSQL already has tenant-scoped unique idempotency and FK coverage; Redis PONG alone neither proves nor disproves transactional correctness. Ops-only commit 7dc2fe4 and unchanged application release d9a60ddd were separately identified; actual new application deployment requires SHA/bundle receipt.

Rollback uses canonical last healthy application release. To stop only the new media worker: docker compose -f /opt/hrb-stack/selfhosted-tools/compose.yaml stop media_worker. Installed prior tools are preserved.
