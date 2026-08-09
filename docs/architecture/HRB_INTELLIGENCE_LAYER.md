# HRB Intelligence Layer

Status: ARCHITECTURE_BASELINE
Repository: halavhrb-core/hrb-engine
Branch: hrb-phase3-orchestration

## Purpose

HRB Intelligence Layer is the governed decision layer above existing HRB services and above customer-owned ERP, accounting, fleet, warehouse, GPS, and commerce systems. It complements those systems; it does not require a customer to replace them before joining HRB.

## Mandatory foundations

1. Canonical Data Model — one normalized contract for organizations, users, customers, suppliers, products, inventory, orders, shipments, vehicles, drivers, contracts, invoices, journal entries, locations, documents, and events.
2. Entity and Knowledge Graph — governed relations between every entity, with tenant scope, provenance, timestamps, confidence, and authorization.
3. Event Bus — versioned domain events, idempotency keys, replay controls, dead-letter handling, audit evidence, and tenant boundaries.
4. Integration Hub — adapters for APIs, webhooks, SFTP, signed file import/export, database views, and approved RPA only when no supported interface exists.
5. Decision and Agent Runtime — specialized agents call approved tools and evidence sources; no agent receives unrestricted database, secret, or production-write access.
6. Feature Flags and Entitlements — every capability is enabled by tenant, plan, role, legal admission, and operational readiness.
7. Capability Matrix — one owner-visible register for UI, API, workflow, webhook, mobile, agent, permissions, tests, documentation, SDK, dependencies, and verified deployment state.
8. Observability and Evidence — OpenTelemetry-compatible traces, correlation IDs, immutable audit references, source provenance, and measurable service objectives.
9. Analytics Layer — governed historical analytics and warehouse/lake interfaces; personal data minimization and retention rules apply before ingestion.
10. Extension Layer — Plugin SDK, developer marketplace, partner marketplace, workflow store, and agent marketplace only after signing, review, isolation, billing, and revocation controls exist.

## Decision flow

A business request enters through an authenticated tenant and is normalized into the Canonical Data Model. The layer then evaluates permissions, subscription entitlement, Legal Data Admission Gate, privacy purpose, data classification, current operational state, applicable rules, available integrations, and human-approval requirements. It may recommend, simulate, execute an approved low-risk action, or stop fail-closed.

## Required specialized agents

- Platform maintenance and reliability
- Accounting and reconciliation
- Saudi compliance and privacy guidance
- Logistics planning and fleet operations
- Spare parts and inventory
- Integrations, credentials, and connector health
- Market and price research with dated source evidence
- Security and incident response
- Customer onboarding and subscriptions

An agent is not considered production-ready because a label or UI card exists. Production-ready means: approved tools, tenant-scoped permissions, source evidence, deterministic guardrails, audit trail, tests, restart persistence, rate limits, human escalation, and verified deployment.

## Integration priority

1. Read-only discovery and export.
2. Canonical mapping and reconciliation report.
3. Controlled bidirectional synchronization with idempotency and conflict handling.
4. Event-driven automation.
5. Approved agent actions.

ZATCA and banking production connections are explicitly outside the first-customer pilot until separate approval and credentials are provided.

## Non-negotiable gates

- Legal Data Admission Gate remains LOCKED by default.
- No production personal data before official organization registration, verified tenant membership, active entitlement, privacy/DPA/retention/incident controls, data-residency review, and cross-tenant tests.
- No client-supplied tenant identifiers.
- No silent external AI, voice, location, or file transfer.
- No connector may bypass the canonical audit and policy layer.
