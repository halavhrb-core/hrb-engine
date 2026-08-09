# Tenant and Identity Isolation Standard

## Scope

This standard governs every API, background job, database query, cache entry, file, event, search index, analytics view, AI request and integration call in HRB ENGINE.

## Isolation hierarchy

- Platform
- Tenant
- Organization
- Branch
- Workspace or business unit
- User/session/device

A child scope may not widen its authority beyond its authenticated parent scopes.

## Trusted context

The server constructs a trusted context from an authenticated, active session. Minimum fields:

- user_id
- session_id
- tenant_id
- organization_id
- allowed_branch_ids or active_branch_id
- roles and explicit permissions
- enabled modules
- token audience, jti and expiry

Client headers, route parameters and request bodies are untrusted selectors. They must match the server-side context and never establish it.

## Fail-closed rules

Requests are rejected when:

- tenant or organization is missing;
- session is absent, revoked, expired or inconsistent;
- user is disabled or moved to another organization;
- requested branch is outside the session scope;
- permission or module is unknown;
- a referenced record belongs to another tenant;
- background work lacks a signed execution context.

No implicit fallback tenant is permitted.

## Database enforcement

Every tenant-bearing table must use a non-null tenant/organization key unless explicitly classified as platform-global reference data. Requirements:

- tenant predicates in all repositories;
- composite unique constraints include tenant context;
- cross-table references preserve tenant equality using composite foreign keys or transactional validation;
- privileged maintenance paths are isolated, audited and unavailable to normal application roles;
- PostgreSQL deployments should use FORCE RLS where adopted; MySQL deployments enforce equivalent repository and constraint controls;
- tests attempt unauthorized cross-tenant reads, writes, updates, deletes, aggregates and relationship traversal.

## Authorization model

Authorization is additive and explicit:

- role grants permissions;
- organization membership limits scope;
- branch/workspace assignment narrows scope;
- module enablement gates feature availability;
- resource policy may apply ownership, value, time, location and workflow-state conditions.

The frontend may hide unavailable actions, but the backend repeats every check.

## Platform owner separation

Platform-owner authority is granted only by an explicit server-side allowlist or dedicated platform membership. Tenant names, default ids, email domains or UI labels never grant platform authority. Platform operations use separate procedures, stronger authentication and complete audit records.

## Session security

- Access tokens require sid, jti, aud, subject and expiry.
- Each access token maps to an active server-side session.
- Refresh-token rotation detects reuse and revokes the token family.
- Role, tenant, user-state or password changes invalidate affected sessions.
- Sensitive actions may require step-up authentication.
- Device and IP metadata support risk controls but do not replace identity.

## Service accounts and jobs

Service accounts are non-human identities with least privilege, owner, purpose, expiry/review date and secret rotation. Jobs carry an immutable tenant execution envelope. Cross-tenant batch jobs process one tenant partition at a time and emit per-tenant audit evidence.

## Cache, queues and search

Cache keys, queue messages, locks and search documents include tenant context. Shared caches cannot store unscoped business objects. Consumers validate message tenant context before processing. Search filters are server-injected and cannot be removed by user queries.

## File and object isolation

Object keys use non-guessable ids and tenant prefixes. Download authorization is evaluated at request time. Signed URLs are short-lived, purpose-limited and never substitute for tenant checks. Metadata and object deletion follow retention policy and audit requirements.

## AI isolation

AI prompts and retrieval indexes are tenant-scoped. No tenant data enters another tenant's context, logs or evaluation set. Sensitive fields are minimized or redacted. AI tools receive the same authorization envelope as human operations and cannot approve or execute privileged actions autonomously.

## Integration isolation

Credentials may be platform-wide or tenant-specific, but their ownership is explicit. Outbound payloads are constructed only from the authorized tenant context. Webhook signatures, replay protection, idempotency and tenant routing are mandatory.

## Audit evidence

Security-relevant events record actor, session, tenant, organization, branch, action, target, outcome, reason code, correlation id and timestamp. Denied cross-tenant attempts are logged without exposing protected record contents.

## Required test matrix

At minimum:

1. Tenant A cannot read, mutate or infer Tenant B data.
2. Aggregate counts and search results do not leak other tenants.
3. Foreign identifiers from another tenant are rejected.
4. Revoked sessions fail immediately.
5. Disabled modules and unknown permissions fail closed.
6. Platform owner, tenant admin, branch manager, limited user, read-only user and service account are tested separately.
7. Cache, file, queue, webhook and AI paths preserve isolation.
8. Error messages do not reveal existence of unauthorized records.