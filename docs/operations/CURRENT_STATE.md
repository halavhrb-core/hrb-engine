# Current state

Updated: 2026-08-07T04:18:00+03:00
Repository: `halavhrb-core/hrb-engine`
Branch: `hrb-phase3-orchestration`
Platform: `https://hrb.it.com`
Server: `HRB705`
Database: PostgreSQL
Draft PR: `#7` — open, unmerged

## Current operating decision

- Production runtime is healthy and served from the canonical branch.
- Real customer data remains `LOCKED` by the **Legal Data Admission Gate / بوابة القبول النظامي للبيانات الحقيقية**.
- No owner, Manus, agent, client, header, or UI action may bypass the gate.
- ZATCA and banking production integrations are excluded from the first-customer pilot.
- Private owner agents use baseline policy `HRB_SOURCE_BOUND_V1`: source-only by default, public web/model general knowledge denied, and no verified evidence means refusal.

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
- First four tasks of the ten-task source-agent rollout are completed and verified; Claude review tasks 5-6 and Manus implementation tasks 7-10 remain.
- Exact task packs are stored in `docs/operations/CLAUDE_PRIVATE_AGENTS_TASKS.md` and `docs/operations/MANUS_PRIVATE_AGENTS_TASKS.md`.

### Customer and owner screens

- Customer subscription route: `/subscription`.
- Default trial policy: 90 days after official organization verification; full-platform trial, no automatic charge or renewal; paid subscription required after expiry.
- Privacy and consent route: `/privacy`.
- Owner route: `/admin/platform`, visible only to authenticated `admin` role.
- Owner capability matrix: `/admin/capabilities`.
- Owner diagnostic agent is evidence-backed and read/diagnostic oriented; source-ingestion/versioning UI and fully source-grounded specialist runtime remain part of Manus tasks 7-10.

### Architecture baselines

- `docs/architecture/HRB_INTELLIGENCE_LAYER.md` defines the Canonical Data Model, Knowledge Graph, Event Bus, Integration Hub, agent runtime, feature flags, Capability Matrix, analytics, marketplace, and extension layers.
- `docs/integrations/ACCOUNTING_INTEGRATION_CONTRACT.md` defines protected read-only-first integration for customer accounting/ERP systems, including Al-Shamel as a candidate only after official specifications and permissions.
- `docs/compliance/SAUDI_REAL_DATA_GO_LIVE_GATE.md` defines the permanent Saudi real-data release invariant.
- `docs/operations/PRIVATE_SOURCE_AGENTS_PLAN.md` defines the 4/2/4 agent rollout and source-only answer contract.

## Latest verified gates

- Private-agent implementation SHA: `6929ccf7df9e8b4297c546010e601b81dbc4efe9`.
- TypeScript: PASS.
- Production build: PASS.
- Focused privacy/source/admission/isolation tests: 12/12 PASS.
- Focused authentication test: 1/1 PASS.
- Focused total: 13/13 PASS.
- Migration `0005_legal_data_admission.sql`: applied successfully and idempotently on HRB705.
- Canonical deployment verification for the implementation SHA: PASS.

## Remaining P0/P1 work

### P0 before real customer data

1. Create and verify the official Barq Ghaith tenant registration and owner/admin account.
2. Tenant-scope every business router and remove it from the permanent lock list only after cross-tenant denial tests pass.
3. Publish approved privacy notice, DPA, retention/deletion policy, incident response, processor register, and data-residency/cross-border assessment.
4. Configure HRB-owned production object storage and run upload/download/delete/restore tests.
5. Configure project-owned OpenAI/DeepSeek credentials and run tenant-scoped AI/voice E2E; do not rely on a managed test credential.
6. Configure restricted Google browser/server keys and run map/location E2E without collecting location before consent/lawful basis.
7. Complete official organization onboarding/login, role invitation, trial activation/expiry, and subscription suspension E2E.
8. Complete backup/restore, load, mobile, audit, incident, consent-revocation, rollback, and deployed-SHA parity evidence.

### P1 source-bound private agents

- Claude tasks 5-6: ontology/source-authority/conflict audit and hallucination/compliance red-team matrix.
- Manus task 7: PostgreSQL-backed source ingestion/version/approval/revocation and HRB-owned storage.
- Manus task 8: owner-only Agent & Source Manager UI.
- Manus task 9: source refresh/version/conflict/quarantine/approval pipeline.
- Manus task 10: source-grounded agent runtime E2E with citations, restart persistence, cross-tenant denial, prompt-injection, stale/conflict/revoked/no-source tests.

### P1 after protected pilot admission

- Read-only accounting/ERP connector discovery and canonical mapping for Barq Ghaith's existing systems.
- Reconciliation before any bidirectional write.
- Canonical data model implementation, knowledge graph, event bus, feature flags, plugin SDK, marketplaces, workflow store, and governed analytics.

## Known platform blockers

- Google Maps keys/billing/API restrictions require Google Cloud account access.
- Production AI, voice transcription, and object storage require project-owned secrets/configuration; secret rotation or activation requires the applicable external-account action and approval.
- Official Barq Ghaith registration facts, authorized administrator, commercial-registration verification evidence, retention decisions, processor contracts, and existing accounting-system specifications must come from the organization or approved provider records.
- Arbitrary Claude coding execution is not connected in the current control plane; Claude tasks are prepared as a review-only copy pack.
- The installed Manus connector in this ChatGPT session exposes content/research builders rather than arbitrary repository coding; Manus coding tasks are prepared as an exact resume pack for the environment where Manus has repository access.
- GitHub Actions startup/billing issue remains separate from the HRB705 canonical deployment gate.

## Prohibited claims

- A UI card or agent name is not evidence of a production-ready service.
- A local or n8n connector smoke test is not proof of customer-chat E2E.
- A deterministic source-only baseline is not the same as the full PostgreSQL source/version/update runtime in Manus tasks 7-10.
- Remediation does not erase a historical privacy or security incident.
- No real data may be requested or entered before the official organization registration/login and admission status are verified.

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
- **Runtime:** deterministic source retrieval + PostgreSQL VERIFIED sources
- **Refusal:** REFUSED_NO_VERIFIED_SOURCE when no evidence
- **Tests:** 11/11 pass

### Test Results
- **TypeScript:** 0 errors
- **Build:** 267.4kb
- **Tests:** 58/78 pass (20 failed = 18 BLOCKED_CONNECTOR + 2 AI provider state mismatch)
- **Source-bound tests:** 11/11 pass
- **Secret scan:** 0 hardcoded secrets
