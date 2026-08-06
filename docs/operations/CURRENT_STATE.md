# Current state

Updated: 2026-08-07T01:49:00+03:00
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

### Customer and owner screens

- Customer subscription route: `/subscription`.
- Default trial policy: 90 days after official organization verification; full-platform trial, no automatic charge or renewal; paid subscription required after expiry.
- Privacy and consent route: `/privacy`.
- Owner route: `/admin/platform`, visible only to authenticated `admin` role.
- Owner capability matrix: `/admin/capabilities`.
- Owner diagnostic agent is evidence-backed and read/diagnostic oriented; specialized accounting, legal, logistics, spare-parts, integration, and market-research agents remain partial/planned until they have approved tools, tests, audit, and E2E evidence.

### Architecture baselines

- `docs/architecture/HRB_INTELLIGENCE_LAYER.md` defines the Canonical Data Model, Knowledge Graph, Event Bus, Integration Hub, agent runtime, feature flags, Capability Matrix, analytics, marketplace, and extension layers.
- `docs/integrations/ACCOUNTING_INTEGRATION_CONTRACT.md` defines protected read-only-first integration for customer accounting/ERP systems, including Al-Shamel as a candidate only after official specifications and permissions.
- `docs/compliance/SAUDI_REAL_DATA_GO_LIVE_GATE.md` defines the permanent Saudi real-data release invariant.

## Latest verified gates

- TypeScript: PASS.
- Production build: PASS.
- Focused privacy/admission/isolation tests: 8/8 PASS.
- Focused authentication test: 1/1 PASS.
- Migration `0005_legal_data_admission.sql`: applied successfully and idempotently on HRB705.
- Canonical deployment and public service: PASS for the implementation baseline before this documentation refresh.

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

### P1 after protected pilot admission

- Read-only accounting/ERP connector discovery and canonical mapping for Barq Ghaith's existing systems.
- Reconciliation before any bidirectional write.
- Specialized agent tools and workflows with evidence and human approval.
- Canonical data model implementation, knowledge graph, event bus, feature flags, plugin SDK, marketplaces, workflow store, and governed analytics.

## Known platform blockers

- Google Maps keys/billing/API restrictions require Google Cloud account access.
- Production AI, voice transcription, and object storage require project-owned secrets/configuration; secret rotation or activation requires the applicable external-account action and approval.
- Official Barq Ghaith registration facts, authorized administrator, commercial-registration verification evidence, retention decisions, processor contracts, and existing accounting-system specifications must come from the organization or approved provider records.
- GitHub Actions startup/billing issue remains separate from the HRB705 canonical deployment gate.

## Prohibited claims

- A UI card or agent name is not evidence of a production-ready service.
- A local or n8n connector smoke test is not proof of customer-chat E2E.
- Remediation does not erase a historical privacy or security incident.
- No real data may be requested or entered before the official organization registration/login and admission status are verified.
