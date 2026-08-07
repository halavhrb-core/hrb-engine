# HRB Private Source-Bound Agents — 10 Task Rollout

Status: BASELINE_COMPLETED_TASKS_1_TO_4
Policy: `HRB_SOURCE_BOUND_V1`
Repository: `halavhrb-core/hrb-engine`
Branch: `hrb-phase3-orchestration`
Verified baseline SHA: `6929ccf7df9e8b4297c546010e601b81dbc4efe9`

## Definition of "free private agent"

For the first layer, "free" means no additional third-party agent subscription and no mandatory external-model call. The deterministic source-bound retrieval layer reads only HRB-approved sources and can refuse unsupported questions without calling OpenAI, DeepSeek, Claude, Manus, or the public web. Natural-language model synthesis, when later enabled, may have provider inference cost unless a separately approved local model is deployed.

## Five mandatory gates

1. G1 Ingestion — registered source identity, owner, type, path and declared scope.
2. G2 Freshness — current source is read at request time; expired material is rejected.
3. G3 Authority — only canonical HRB or explicitly approved owner/tenant sources.
4. G4 Consistency — evidence is not silently reconciled; canonical priority and hashes preserve conflicts and provenance.
5. G5 Purpose Fit — source must directly support the question and the agent's authorized domain.

The default decision is DENY. No verified evidence means no answer.

## Task allocation

### ChatGPT / HRB central executor — 4 tasks

1. **Private Agent Registry** — define specialized owner agents and their domains, keywords, source tags, and source-only restrictions. **COMPLETED**.
2. **Five-Gate Source Governance** — canonical sources, source priorities, fail-closed rules, external-web deny, external-knowledge deny. **COMPLETED**.
3. **Deterministic Source-Only Enforcement Engine** — route questions, read live approved sources, compute source SHA-256, extract direct evidence, refuse when unsupported. **COMPLETED**.
4. **Deployment Gate Tests and Evidence** — source-bound/privacy/admission/auth tests plus TypeScript/build/deployment verification. **COMPLETED** at SHA `6929ccf7df9e8b4297c546010e601b81dbc4efe9`; focused tests **13/13 PASS**, TypeScript and production build PASS, verified deployment completed.

### Claude — 2 tasks

5. **Ontology, Source Authority and Conflict Audit** — adversarial architecture review of agent domains, canonical source hierarchy, freshness, conflicts, versioning, purpose limitation, and whether the five gates are sufficient.
6. **Hallucination/Compliance Red-Team Suite** — produce adversarial questions and expected fail-closed behavior, including stale sources, contradictory sources, missing evidence, prompt injection inside documents, personal data, legal claims, prices, maps/location, accounting, and cross-tenant attempts.

Claude is review-only for these tasks: no production writes, no secrets, no independent facts inserted into HRB knowledge. Findings must cite only the provided HRB source pack and mark any unsupported recommendation as `PROPOSAL_NOT_SOURCE_FACT`.

### Manus — 4 tasks

7. **Source Ingestion and Version Store** — protected upload/import API/UI, source metadata, owner/tenant scope, versions, hashes, approvals, expiry and revocation, backed by PostgreSQL and HRB-owned storage.
8. **Owner Agent & Source Manager UI** — owner-only console to create/configure private agents, assign sources, see gate status, citations, failures, provenance, version history and source coverage.
9. **Refresh and Verification Pipeline** — scheduled/manual source refresh, connector reads, freshness checks, duplicate/conflict detection, quarantine, approval workflow, audit and rollback. No source becomes answerable before all five gates pass.
10. **Source-Grounded Agent Runtime E2E** — expose approved private agents inside owner portal, retrieve verified source packs, generate answers only from those packs, force citations/evidence, refuse unsupported requests, block public web/unsupported memory, log every source used and run restart/cross-tenant/security tests.

## Specialized private agents in baseline registry

- Platform maintenance and reliability
- Accounting and financial integration
- Saudi compliance and privacy
- Logistics and fleet
- Spare parts and inventory
- Integrations, credentials and connectors
- Market and price research
- Customer onboarding and subscriptions

## Non-negotiable answer contract

Every answer must include source evidence or return `REFUSED_NO_VERIFIED_SOURCE`. The runtime must not silently fall back to model memory, public web search, another agent's memory, or an unapproved connector.

## Source update contract

Owner/tenant materials enter as `PENDING`. They become `VERIFIED` only after all five gates pass. A material source update creates a new version and invalidates prior derived answer packs until re-verification completes. Revoked or expired sources become non-answerable immediately.
