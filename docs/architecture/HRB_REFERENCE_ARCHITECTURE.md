# HRB Reference Architecture

## Architectural stance

HRB ENGINE is a modular, multi-tenant enterprise operations platform. The canonical runtime remains the existing React/Vite frontend, Express/tRPC application services, and Drizzle-backed persistence until an approved ADR changes that baseline. No parallel backend or ORM may be introduced merely to absorb legacy material.

## Layer model

1. Experience layer: Arabic-first RTL web, PWA, mobile surfaces, accessibility, role-aware navigation.
2. Application layer: tRPC/API procedures, use cases, validation, orchestration, idempotency.
3. Domain layer: shared ERP capabilities plus isolated sector modules.
4. Data layer: tenant-scoped repositories, migrations, audit records, object storage metadata.
5. Integration layer: adapters for maps, messaging, payments, government systems, insurance and webhooks.
6. Security layer: session-bound identity, tenant context, authorization, encryption, rate limiting and audit.
7. Operations layer: health, metrics, logs, backups, restoration, CI gates and deployment controls.

## Canonical domains

### Shared core
- Identity and access.
- Tenants, organizations, branches and workspaces.
- Parties: customers, suppliers, partners and employees.
- Products, services, catalogues and pricing.
- Tasks, approvals, documents, communications and notifications.
- Inventory, warehouses, finance contracts and shared reporting interfaces.

### Sector modules
Logistics, grocery/POS, spare parts and workshops, contracting, maintenance, manufacturing, agriculture, restaurants/cafes, service offices, ecommerce, and media/AI studio are optional modules. A tenant enables only approved modules.

## Module contract

Every module must declare:
- module id and version;
- required permissions;
- routes and navigation entries;
- database ownership and migrations;
- emitted and consumed events;
- integration dependencies;
- feature flags;
- health checks;
- test evidence;
- data-retention requirements.

A module cannot directly access another module's private tables. Cross-domain operations use an application service, approved read model, or versioned event/API contract.

## Rooms and plugs

A room is a bounded business capability exposed to a tenant. A plug is a disabled-by-default integration adapter attached through a stable contract. Rooms may operate without optional plugs. Plug failure must not corrupt the domain transaction.

## API and event rules

- APIs are versioned where externally consumed.
- Commands are idempotent when retries are possible.
- Events include event_id, event_type, schema_version, occurred_at, tenant context, actor/session where applicable, correlation_id and payload digest.
- Consumers reject events with missing or conflicting tenant context.
- Outbox/inbox patterns are required for reliable cross-service delivery when asynchronous execution is introduced.

## Data ownership

Each table has one owning domain. Shared identifiers are referenced through approved foreign keys or immutable external ids. Tenant-bearing relations use composite constraints where practical to prevent cross-tenant references.

## Financial-system boundary

The independent financial system is not copied into the operational core. Integration uses explicit accounting contracts, posting requests, status events and reconciled identifiers. The operational platform cannot mutate posted journals.

## Deployment boundary

Production topology may use containers and a reverse proxy, but architecture is independent from a specific public domain. Public exposure requires acceptance gates, TLS, secret management, backups, recovery proof and security verification.

## Prohibited architecture patterns

- Client-selected tenant context without server binding.
- Hidden fallback to tenant 1 or an implicit default tenant.
- Wildcard administrator permission.
- Direct database access from the browser.
- Shared service accounts for human users.
- Business logic duplicated across frontend and backend as independent authorities.
- Production mock data or fabricated KPIs.
- Unversioned integration payloads.
- Copying entire legacy applications into the runtime without adaptation and tests.