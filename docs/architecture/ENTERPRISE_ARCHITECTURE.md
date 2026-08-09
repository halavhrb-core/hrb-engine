# HRB ENGINE Enterprise Architecture

## 1. Architecture objective
HRB ENGINE is a modular multi-tenant ERP. Business sectors are deployable modules over one shared core. Logistics is one module, not the platform identity.

## 2. Logical layers
1. Experience: Web, PWA, mobile shells, role-aware navigation.
2. API: Express/tRPC and explicit public integration contracts.
3. Application: use-cases, workflows, approvals, orchestration.
4. Domain: aggregates, policies, validations, events.
5. Shared core: identity, tenancy, RBAC, audit, documents, notifications, reporting.
6. Infrastructure: PostgreSQL/MySQL according to the approved runtime, cache, object storage, secrets, observability.
7. Integrations: adapters only; no provider logic inside domain modules.

## 3. Enterprise hierarchy
Platform > Tenant > Organization > Branch > Workspace > Business Unit > Module.
A user may have memberships in more than one organization, but every request operates under one explicit active context.

## 4. Module contract
Each module must define metadata, dependencies, permissions, routes, entities, events, migrations, UI entry points, tests, and acceptance gates. A module may not bypass shared identity, tenancy, audit, or authorization services.

## 5. Shared services
- Identity and session lifecycle
- Tenant and organization context
- RBAC/ABAC policy enforcement
- Audit and evidence chain
- Documents and attachments
- Approvals and separation of duties
- Notifications and communication adapters
- Reporting and analytics
- Search, cache, and event delivery with tenant scoping

## 6. Integration pattern
External systems connect through versioned adapters with idempotency keys, timeouts, bounded retries, circuit breakers, correlation IDs, audit records, and kill switches. Government and financial integrations remain disabled by default until approved.

## 7. Data ownership
Each operational aggregate has one owning module. Cross-module reads use approved application services, projections, or events. Direct cross-module table mutation is prohibited.

## 8. Event architecture
Events carry tenant_id, organization_id, actor, correlation_id, causation_id, schema_version, occurred_at, and idempotency_key. Consumers must reject missing or conflicting tenant context.

## 9. Deployment boundaries
`hrb-engine` is the only operational source. `hrb-backend` is an engineering knowledge and extraction source. The independent financial system integrates through APIs/events and must not become an ungoverned duplicate core.

## 10. Non-functional requirements
Fail closed, least privilege, reversible migrations, observable operations, Arabic-first RTL, responsive design, offline-safe mobile flows where approved, no production mock data, and no public exposure before acceptance gates.