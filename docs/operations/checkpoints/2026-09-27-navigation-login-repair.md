# 2026-09-27 Owner navigation and login discoverability

Base: b78acd3ab7f17906869223f38896e983d1f4e079; canonical branch hrb-phase3-orchestration.

Implemented additively: owner menu entries for tenant registry, AI providers/keys and Microsoft configuration; owner mobile shortcuts; tenant-name/code search; visible unavailable Google entry; server-reported SMTP configuration state with login notice. Existing routes, role checks and tenant isolation preserved.

Validation: TypeScript check and production build pass; 39 targeted login, RBAC, navigation and guard tests pass. No real messages sent, no customer data transferred, no credentials changed.

Runtime findings: Google reports configuration_required. SMTP_HOST/USER/PASS absent from the running hrb-platform process and three documented HRB env files. Microsoft reports configured, not an end-to-end login guarantee. Existing chat namespace was explicitly replaced by governed AI business services; there is no conversational endpoint to expose. Tenant registry is metadata only, not a tenant impersonation facility. Factory operational entry and conversational AI remain separate unresolved implementation work.

Production: pending canonical push, CI and guarded deployment receipt. Do not interpret this checkpoint as production completion or first-customer readiness. Communications integration remains deferred.

Follow-up evidence: canonical CI run 36359765318 passed 877/879 tests; only two legacy navigation expectations required provider settings to stay hidden. Updated those expectations to the owner's explicit request while asserting tenant exclusion and server owner-only route registration. Runtime tenant registry currently contains only burq-ghaith; Shumoukh Al Wadi has not been provisioned. No production cutover performed.
