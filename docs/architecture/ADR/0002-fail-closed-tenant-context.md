# ADR-0002: Fail-Closed Server-Bound Tenant Context

- Status: Accepted
- Date: 2026-07-29

## Context

Tenant identifiers can appear in headers, route parameters, request bodies, jobs and events. Accepting any client-supplied identifier as authority enables spoofing and cross-tenant access. Historical implementations also risk implicit fallback to a default tenant.

## Decision

The server derives tenant, organization, branch and workspace authority from an authenticated active session or a signed service execution envelope. Client-provided scope values are selectors only and must match the trusted context. Missing, unknown or conflicting scope fails closed. No implicit tenant fallback is allowed.

## Enforcement

- Session-bound `sid`, `jti`, `aud`, subject and expiry.
- Active membership and user status verification.
- Tenant predicates in repositories and relationship checks.
- Scope-bearing cache keys, messages, files and search documents.
- Negative cross-tenant tests across all access paths.

## Consequences

Some legacy endpoints and jobs may require refactoring. This is intentional; compatibility must not weaken isolation.

## Rejected alternatives

- Trusting `X-Tenant-ID` alone.
- Inferring authority from tenant names, email domains or UI state.
- Falling back to tenant 1 or `default` when context is absent.

## Reversal

No reversal is permitted without equivalent or stronger isolation evidence and a superseding security ADR.