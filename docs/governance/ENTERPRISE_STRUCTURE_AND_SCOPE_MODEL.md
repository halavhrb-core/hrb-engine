# Enterprise Structure and Scope Model

## Purpose

This document defines the canonical organizational and authorization scopes used by HRB ENGINE. It prevents inconsistent naming, accidental privilege widening and cross-tenant data leakage.

## Canonical hierarchy

1. **Platform** — the HRB service boundary operated by the platform owner.
2. **Tenant** — the contractual customer boundary.
3. **Organization** — a legal or operational entity belonging to one tenant.
4. **Branch** — a physical or administrative branch of an organization.
5. **Workspace / Business Unit** — an optional functional scope such as warehouse, project, farm, workshop or department.
6. **Module** — an enabled business capability.
7. **Resource** — a business record owned by one authoritative scope.

## Cardinality rules

- A tenant owns one or more organizations.
- An organization belongs to exactly one tenant.
- A branch belongs to exactly one organization and inherits its tenant.
- A workspace belongs to one organization and optionally one branch.
- A module enablement is recorded at tenant or organization scope and may be narrowed at branch/workspace scope.
- A user may have memberships in multiple organizations only through explicit, separately auditable memberships.

## Scope keys

Business records use the smallest authoritative scope required:

- `tenant_id` is mandatory for tenant-owned data.
- `organization_id` is mandatory when the record belongs to a specific organization.
- `branch_id` is mandatory for branch-owned operations.
- `workspace_id` is used for finer operational partitioning.

Denormalized scope keys are permitted when they improve enforcement and query safety, provided consistency is protected by constraints and tests.

## Membership model

A membership binds:

- user;
- tenant and organization;
- optional branch/workspace restrictions;
- assigned roles;
- explicit permission overrides when approved;
- validity period and status;
- creator, approver and audit metadata.

A user account is not itself proof of access to any tenant.

## Role model

Canonical role families:

- Platform Owner / Platform Security Administrator.
- Tenant Owner.
- Organization Administrator.
- Branch Manager.
- Department or Workspace Manager.
- Operations User.
- Finance User.
- Auditor / Read Only.
- External Party User.
- Service Account.

Roles are templates. Effective authorization is calculated from membership scope, explicit permissions, module enablement and resource policy.

## Module enablement

A module is not available merely because its code exists. Enablement requires:

- approved module id and version;
- tenant/organization entitlement;
- required migrations;
- permissions and navigation registration;
- operational readiness;
- feature flags and dependency checks.

Unknown or disabled modules fail closed.

## Resource ownership

Every resource type declares:

- owning domain;
- authoritative scope;
- creation and mutation permissions;
- retention class;
- audit sensitivity;
- allowed cross-domain references;
- export and deletion rules.

## Cross-organization operations

Cross-organization activity is prohibited by default. When a legitimate workflow spans organizations, it must use one of:

- platform-governed shared reference data;
- explicit inter-organization agreement object;
- brokered transaction with separate records per organization;
- approved API/event contract with mapped external identifiers.

Direct sharing of mutable tenant rows is not permitted.

## External users

Customers, suppliers, drivers, contractors and partners receive constrained external memberships. They cannot inherit internal staff roles. Their access is limited to explicitly related resources and dedicated procedures.

## Data residency and retention labels

Each domain classifies data as public reference, internal, confidential, personal, sensitive personal, financial or regulated evidence. Storage, encryption, retention and export controls follow the strongest applicable classification.

## Administrative operations

Bulk import, export, impersonation, support access and migration operations require elevated, time-limited authorization and produce complete audit evidence. Support personnel cannot access customer data by default.

## Invariants

- No resource changes tenant after creation except through a controlled migration.
- Organization and branch moves preserve audit history and authorization checks.
- Deleting a parent scope cannot orphan child records.
- Tenant suspension blocks interactive and automated business operations while preserving required records.
- Scope ids supplied by clients are validated against trusted session memberships.