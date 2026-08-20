# HRB Privacy, Isolation, Voice, and Integration Gates

Updated: 2026-08-07
Task: `HRB-REAL-WIRING-FULL-WRAP-20260806-V1`

## Enforced now

### Tenant isolation
- Tenant identity is loaded from `tenant_memberships` after server-side authentication.
- Tenant values from headers, query strings, client payloads, `DEFAULT_TENANT_ID`, `default`, and `1` are rejected.
- Legacy business-data routes are compiled closed until every underlying SQL query is tenant-scoped and cross-tenant tests pass.
- Platform-owner `adminProcedure` remains separate from tenant procedures.

### Privacy
- AI text requests require an explicit per-request consent flag.
- Common Saudi identity, mobile, email, precise-location, and payment-card patterns are rejected before external AI processing.
- External AI processing is disabled unless `HRB_AI_EXTERNAL_PROCESSING_ENABLED=true` is intentionally configured.
- API responses hide stack traces and raw SQL details.
- Production bearer-token fallback is disabled unless explicitly enabled; normal secure cookies remain the default.

### Voice
- Recording requires explicit recording consent.
- External transcription requires a second explicit consent and `HRB_VOICE_EXTERNAL_PROCESSING_ENABLED=true`.
- Uploads use an HRB-owned S3-compatible adapter only; Manus Forge and `/manus-storage` are not production paths.
- File type, non-zero size, 16 MB limit, encrypted-object metadata, tenant, user, session, and correlation ID are verified.
- Voice metadata and consent timestamps persist in PostgreSQL.

### Integrations
- OpenAI and DeepSeek are the only chat provider paths in the production adapter.
- The adapter refuses execution without the server gate and approved request metadata.
- Provider secrets remain server-side.
- HRB storage configuration rejects Manus/Forge endpoints and non-HTTPS production endpoints.

## Gate status

| Gate | Status |
|---|---|
| Anonymous business-data access | CLOSED |
| Legacy real-data routes | CLOSED pending tenant-scoped SQL rewrite |
| Tenant from client/default fallback | CLOSED |
| AI external text processing | CLOSED by default |
| Voice external transcription | CLOSED by default |
| Manus Forge production storage | CLOSED |
| HRB-owned encrypted storage | CONFIGURATION REQUIRED |
| Barq Ghaith real-data onboarding | BLOCKED until tenant-scoped SQL E2E passes |

## Required before opening real data

1. Rewrite each logistics, fleet, customer, employee, invoice, trip, inventory, and sales query with mandatory `tenant_id` predicates.
2. Add tenant columns and constraints to every business table through a reviewed non-destructive migration.
3. Pass cross-tenant read/write/IDOR tests on HRB705 PostgreSQL.
4. Configure and test HRB-owned encrypted object storage.
5. Configure project-owned AI credentials and approve the external-processing policy.
6. Pass voice upload, object verification, transcription, restart persistence, retention, and deletion tests.
7. Record the Barq Ghaith membership and RBAC assignments server-side.

No real customer data is authorized merely by deploying these gates. Opening the real-data gate requires a later evidence-backed commit and explicit recorded state change.
