# HRB self-hosted supporting tools

Runtime: /opt/hrb-stack/selfhosted-tools. Canonical source: ops/selfhosted-tools.
No customer data was used by the checks. No provider credentials were created.

## Deployed locally
- LanguageTool 6.8 / Java 21: http://127.0.0.1:18010. Arabic and English synthetic POST checks passed. Only language-en and language-ar are installed; cloud AI rules are not included.
- go2rtc 1.9.14: http://127.0.0.1:11984. Empty stream inventory; no camera connectivity or recordings verified. RTSP/WebRTC listeners disabled until configured.
- Redis 7.4.10: 127.0.0.1:16379. Cache-only, no persistence, maxmemory 128MB, loopback binding. Not yet configured as HRB job queue.
- FFmpeg 5.1.9 + Sharp 0.35.5/libvips 8.18.7: CLI image hrb/media-tools:20261007, run without network and with read-only filesystem. libvips/Sharp built from verified official source for this older virtual CPU.

n8n 2.42.4 and PostgreSQL are existing services, preserved. Existing operations_outbox, operations_idempotency, operations_audit_events were confirmed read-only; no parallel tables or database authority was added.

## Downloaded and verified, not deployed for customers
- Traccar 6.16.0: passed boot, 51-table initialization and /api/server with disposable PostgreSQL, registration disabled. Test containers were removed after receipts were captured. Real deployment requires a dedicated approved schema in existing PostgreSQL, access mapping and GPS protocol/port configuration.
- Frigate 0.18.0: Python package import passed without startup. Default SQLite prevents deployment under PostgreSQL-only policy.
- Shinobi: official dev image pinned by digest in receipt, JavaScript syntax passed without startup. Default MariaDB prevents deployment under PostgreSQL-only policy. Mutable dev tag is not a stable-version assurance.

## Reproduce and operate
On the server:
```bash
docker compose -f /opt/hrb-stack/selfhosted-tools/compose.yaml config --quiet
docker compose -f /opt/hrb-stack/selfhosted-tools/compose.yaml up -d languagetool go2rtc redis
python3 ops/selfhosted-tools/verify.py /opt/hrb-stack/selfhosted-tools/verification.json
```
Build images in this directory with Dockerfile.media / Dockerfile.languagetool before starting an uncached new server. Source builds need internet and sufficient disk/RAM. Dockerfiles pin base images and libvips release checksum; Debian packages and Maven transitive resolutions may change on a fresh build. Current image hashes are recorded in the receipt.

Rollback ONLY this installation:
```bash
docker compose -f /opt/hrb-stack/selfhosted-tools/compose.yaml down
```
This stops only three new support containers; it does not change n8n, production PostgreSQL, HRB application release, engineer checkout or customer data. Keep source and images for recovery.

Do not expose support ports publicly. To integrate, use existing HRB job/outbox/idempotency/audit contracts, enforce tenant scope, and validate a bounded synthetic action before enabling each real provider. Current installation does not prove social posting, tenant isolation for new tool adapters, store/accounting integration, or live camera/GPS ingestion.

## Cost/license boundaries
Self-hosted tools still cost CPU/storage/backup/maintenance. No 80% savings claim was validated. n8n community backend use and customer-accessible workflow editing have different license conditions; SaaS/agency embedding must be checked against official FAQ. No paid API/subscription was activated.

## Published content adapter (2026-10-07)
The existing /sectors/ai page uses admitted chat.proofread / chat.prepareMedia. Local media_worker listens only on 127.0.0.1:18120, image hrb/media-tools:20261007-integrated. Run up -d media_worker together with the prior tools. Inputs <=5MiB; actual download bytes and tenant audit were verified using the canonical disposable PostgreSQL gate. No actual social/camera/GPS execution was enabled. The earlier statement that adapters are pending is superseded for content only. See LOCAL_CONTENT_RELEASE_20261007.json.
