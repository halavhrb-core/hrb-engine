# HRB Engine — Upgrade and Operations Readiness

**Repository:** `halavhrb-core/hrb-engine`  
**Working branch:** `hrb-phase3-orchestration`  
**Status:** Implementation branch; not production-approved.

## Purpose

This document consolidates the useful, non-secret requirements recovered from the project notes. It is the acceptance gate for moving the branch to the live URL. Runtime data, credentials, backups, n8n volumes, and server-specific secrets must never be committed.

## 1. Current upgrade assessment

The branch contains substantial business-platform work, including multi-sector UI, accounting, inventory, HR, projects, integrations, real database routes, RTL/mobile improvements, and TypeScript validation reported in recent commits.

That functional progress is **not sufficient by itself for live deployment**. Production promotion remains blocked until the technical gates below are evidenced by repeatable tests.

## 2. Microsoft authentication requirements

### Customer sign-in

- Support Microsoft personal accounts and external organizational accounts.
- Default new customer role: `customer`.
- Do not grant enterprise membership or privileged roles from Microsoft claims alone.

### Enterprise sign-in

- Support Microsoft 365 organizational accounts.
- Resolve the HRB organization from an approved internal mapping.
- Load tenant membership and roles from the HRB database.
- Reject tenant spoofing and client-supplied privilege escalation.

### Required server routes

- `GET /api/oauth/microsoft`
- `GET /api/oauth/microsoft/callback`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `POST /api/auth/refresh`

### Required persisted entities

- Users
- Organizations
- Organization memberships
- OAuth accounts
- Sessions and refresh-token rotation/reuse state
- Roles and permissions
- Audit events

### Secret handling

The following values belong in the server secret store or protected environment only:

- Microsoft Application Client ID
- Directory Tenant ID
- Client Secret Value
- Redirect URI configuration

Never store real values in Git, logs, screenshots, browser bundles, or chat. Only sanitized examples may be committed.

### Authentication acceptance tests

- Customer personal account login.
- External organization account login.
- Enterprise account login with internal membership lookup.
- Unknown enterprise user denied privileged access.
- State/nonce/PKCE validation.
- Callback and redirect allowlist enforcement.
- Session refresh rotation and reuse rejection.
- Logout invalidation.
- Tenant isolation and RBAC tests.
- Audit event generation without secret leakage.

## 3. Operations layer required before deployment

The repository must provide a repeatable operations layer rather than relying on manual server commands.

### Required documentation

- Operations and lifecycle runbook.
- Architecture and service ownership.
- Network and reverse-proxy topology.
- Central port registry.
- Authentication and secret management.
- Deployment and rollback.
- Backup, restore, and disaster recovery.
- Troubleshooting for Docker, database, n8n, OpenBao, NATS, Tailscale, and Codex Relay where used.

### Required commands or scripts

The exact names may follow the repository conventions, but the capabilities must include:

- `doctor`: read-only environment and dependency diagnosis.
- `start`, `stop`, and `restart`: deterministic service lifecycle.
- `preflight`: configuration, secret-reference, port, migration, and dependency checks.
- `health`: application and dependency health verification.
- `backup` and `restore-check`: recoverable backup and restore validation.
- `rollback`: restore the previously approved release.
- Diagnostic logs with secret redaction and retention rules.

### Port governance

Keep one authoritative registry for application, frontend, database, messaging, n8n, proxy, and relay ports. A startup preflight must detect port conflicts and identify the owning process instead of silently changing ports or failing without diagnosis.

The previously observed Relay/Tailscale conflict on port `8787` is an operational requirement to solve through documented ownership and preflight checks; it is not proof of an application-code defect.

## 4. Server inventory classification

The project notes identify runtime elements that require verification before any cleanup:

### KEEP until dependency tracing proves otherwise

- Active HRB backend and reverse proxy containers.
- HRB databases, uploads, secret references, and environment configuration.
- n8n data and PostgreSQL Docker volumes.
- OpenBao and messaging data.
- Current reverse-proxy and TLS configuration.

### INVESTIGATE / MIGRATE

- Legacy `hrb-platform.service`, `hrb-frontend.service`, and `hrb-ui-lab.service`.
- Multiple HRB working directories and older deployment layouts.
- n8n installation compose files and whether the current HRB release depends on its workflows.
- Server language runtimes and libraries required by the approved build.

### ARCHIVE pending tested restoration

- `/var/backups/hrb_merge_*`
- `hrb-manus-export`
- Previous release packages needed for rollback.

No item becomes a deletion candidate merely because it is outside the web root or does not listen on the public port. Databases, volumes, uploads, credentials, proxies, and background workers are commonly indirect dependencies.

## 5. Promotion gate for the live URL

The branch may be promoted only when all items below pass against the exact commit to be deployed:

- Clean dependency install from lockfiles.
- TypeScript/static checks.
- Unit, integration, authentication, RBAC, and tenant-isolation tests.
- Production build succeeds from a clean checkout.
- Database migrations run successfully on a disposable copy and rollback is documented.
- Secret scan and dependency vulnerability review are completed.
- Health checks pass for application and required dependencies.
- Backup is created and a restore check succeeds.
- Reverse proxy, domain, TLS, callback URLs, and CORS allowlists are verified.
- No mock operational data or exposed secrets are present.
- A staging/internal preview smoke test passes on mobile and desktop.
- Exact commit SHA, image digest, migration version, and rollback artifact are recorded.
- Explicit approval is given for deployment to the live URL.

## 6. Deployment decision

Until the promotion gate is evidenced:

- Keep all accepted work in `hrb-phase3-orchestration`.
- Do not merge to `main`.
- Do not deploy to the live URL.
- Do not delete server files, services, databases, Docker volumes, n8n data, or backups.
- Do not commit secrets or production data.

This document records requirements and safety gates only. It does not claim that Microsoft OAuth, the operations kit, or production deployment is already complete.
