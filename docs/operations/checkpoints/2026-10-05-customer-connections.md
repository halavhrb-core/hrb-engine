# Customer connection center repair — 2026-10-05

Authorization: user requested repair, testing and production publication of visible connections, store providers, messaging/social accounts, the smart layer over existing accounting software, templates, AI and employees; user repeated "continue". Canonical base: d787805fad6f9deef4cb60a9ea51a55edbb05d78. Detached worktree /opt/hrb-worktrees/integrations-20261005 preserves dirty /opt/hrb-engine and other concurrent candidates.

## Implemented

- Explicit global route allow-list includes the catalog; owner access and tenant-admin rejection have regression coverage.
- Platform-owner catalog at /admin/integrations and discoverable link under institutions/services; tenant center stays at /integrations behind tenant RBAC.
- Salla, Zid, Telegram and social catalog entries; customer metadata persists to existing tenant-qualified integration_registry JSONB.
- Encrypted customer-held credentials and bounded read-only official identity probes for Salla, Zid, Telegram and WhatsApp. Admission approval and tenant admin permissions precede external calls. No credential is returned by list/setup or audit.
- Verified authentication persists as AUTH_VERIFIED with is_enabled=false and AUTH_OK_NO_SYNC, never ACTIVE: identity success does not prove synchronization, messaging, publishing or operational data receipt.
- Existing handoff/setup does not disable or overwrite existing configuration; rejected replacement does not change the saved credential.
- Saved tenant step templates reuse existing guarded screens for sites, employees, cameras, accounting, source review, AI, integrations and reports. Template names/steps are validated; unavailable modules and duplicate names are rejected. No new runtime sector is generated.
- Removed old client-only service-generation success and added actionable setup links to the optional connector catalog.
- Legacy integrations data/key routes remain closed; only explicit enterprise-scoped setup methods are reopened.
- No new migration, account, subscription change, external message, real customer record or third-party publication.

## Evidence before publication

Typecheck and production build pass. 835 non-DB tests pass. 21 targeted catalog/probe/navigation checks pass. Six PostgreSQL persistence/isolation/credential/admission/template checks pass against a disposable schema cloned from PostgreSQL and migrated with the canonical list; fixtures use synthetic identities and mocked provider responses. Workflow startup and PostgreSQL contract gates pass.

## Remaining proof

Fresh canonical CI and deployment exact-SHA/backup/health/browser evidence must pass before claiming publication. Provider-account end-to-end tests require each customer's authorization and account assets; physical device/camera verification, ERP ingestion, social OAuth/publishing, message delivery and store synchronization remain unverified and are explicitly shown as pending. No full external integration or absence of every possible defect is claimed.

Live before this candidate: /api/version commit d361f64a53c0866f6ae3846cb6f2a32f5e52893d, canonicalHead e22a977de4bc549f6259aa010e00b827c1c124d6, canonicalAligned=false. Use a new exact-SHA release through scripts/deploy-from-ssh.sh and scripts/deploy-canonical-safe.sh; preserve the old target for application rollback.

Full predeploy PostgreSQL verification exposed an older non-admin test expecting the manager resolver message. Enterprise RBAC now correctly rejects earlier with FORBIDDEN; the regression asserts that structured denial instead of a later resolver message. No access boundary was relaxed.
