# HRB Intelligence Layer

HRB is designed as a protected operating layer above the systems that customers already use. A company is not required to abandon its accounting, inventory, fleet, or ERP program before trying HRB.

## Target architecture

1. **Unified Data Model** — one canonical representation for organizations, customers, orders, shipments, vehicles, drivers, products, suppliers, contracts, invoices, accounts, and evidence.
2. **Knowledge Graph** — relationships across the canonical entities so agents can reason from verified links rather than isolated screens.
3. **Event Bus** — services publish versioned business events instead of making unsafe direct calls.
4. **HRB Intelligence Layer** — evaluates cost, time, capacity, risk, payment status, inventory, route, maintenance, and approval requirements.
5. **Capability Matrix** — evidence-backed status for UI, API, Workflow, Agent, permissions, tests, documentation, SDK, and integration coverage.
6. **Feature Flags** — enable capabilities by tenant, package, approval gate, and legal-data admission.
7. **Plugin SDK** — future controlled extension contract for approved developers.
8. **Workflow Store** — reviewed automation templates with permissions, versioning, and rollback.
9. **AI Agents Marketplace** — specialized agents whose tools and data scopes are explicitly declared.
10. **Partners Marketplace** — approved accounting, logistics, GPS, insurance, storage, and business-service partners.
11. **Data Lake + Analytics** — later-stage historical analytics with retention, lineage, minimization, and access controls.

## Specialized agent registry

Initial owner-visible roles:

- Platform maintenance and diagnostics.
- Accounting and reconciliation.
- Saudi compliance and privacy guidance.
- Logistics planning and exception handling.
- Spare-parts inventory and demand analysis.
- Integration, credentials, and connector health.
- Market and price research with source/date evidence.
- Maps, routes, and fleet signals.
- Voice and document intake.
- Subscription and feature entitlement.

An agent label never implies production readiness. Each agent must declare its data scope, tenant scope, tools, source evidence, approval needs, tests, fallback, and rollback.

## Existing-system integration

HRB starts with read-only imports and reconciliation, then advances to controlled bidirectional synchronization only after evidence.

Supported integration patterns:

- Official API/OAuth.
- Signed webhook.
- Encrypted SFTP/CSV.
- Scheduled controlled CSV import.
- Read-only database replica or approved view.
- Event bus.
- Manual reviewed import.

Adapters are planned for الشامل للمؤسسات، الشامل للشركات، Odoo، Microsoft Dynamics 365، SAP، and Oracle Fusion. No vendor adapter is considered live without official API documentation, sandbox access, mapping, reconciliation tests, tenant isolation, and a processing agreement.

## Decision example

When a customer requests a shipment, the Intelligence Layer may evaluate candidate vehicle, driver, route, estimated time, cost, maintenance state, inventory dependencies, payment risk, and required approvals. It may recommend or request approval; it does not silently execute sensitive actions.

## Permanent constraints

- PostgreSQL is the official database.
- All data and events are tenant-scoped.
- The Legal Data Admission Gate is evaluated before real-data operations.
- External processing is minimized and separately approved.
- Government, banking, and ZATCA production connections are excluded until separately authorized.
