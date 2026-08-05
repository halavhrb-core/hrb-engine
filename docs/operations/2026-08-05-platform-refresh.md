# HRB Platform Refresh — 2026-08-05

## Scope

Operational refresh for the `hrb-phase3-orchestration` branch without merging to `main`, deleting files, or changing DNS.

## Verified baseline

- Repository: `halavhrb-core/hrb-engine`
- Branch: `hrb-phase3-orchestration`
- Baseline commit before refresh: `930937160fc4d4bbe6e5a6716e1810c7153be5c0`
- Pull request: `#7`
- GitHub workflows present:
  - `HRB Canonical CI`
  - `HRB Execution Pulse`
  - `HRB Owner Observer CI`
- n8n deployment workflow: `HRB — Canonical GitHub Auto Deploy`
- Deployment target: `https://hrb.it.com/`

## Deployment controls

The linked deployment workflow performs a PostgreSQL regression gate, dependency installation, type checking, tests, production build, atomic release switching, health checks, and automatic rollback if the public health check fails.

## Restrictions retained

- No merge to `main`
- No force push
- No deletion
- No DNS modification
- No secret or credential disclosure
