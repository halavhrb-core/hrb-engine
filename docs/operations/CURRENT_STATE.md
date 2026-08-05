# Current state

Updated: 2026-08-05T03:00:00+03:00

## Verified
- Repository and branch exist and are writable through the GitHub connector.
- n8n HRB Server Agent is connected to HRB705; manual inventory execution 12126 started.
- The application branch still uses MySQL: `mysql2`, `drizzle-orm/mysql2`, `mysqlTable`, `mysqlEnum`, and `dialect: mysql`.
- Required operating files were absent before this change.
- The current n8n workflow named “HRB Unification — One Time 20260805” is a release-health probe, not a source unification/build implementation.

## Status
- P0 PostgreSQL conversion: IN_PROGRESS
- Microsoft login end-to-end verification: NOT_STARTED
- UI/route/API integration inventory: NOT_STARTED
- HRB705 inventory: WAITING_EXTERNAL (execution 12126)
- Production deployment: BLOCKED_APPROVAL
- Legacy service/file deletion: CANDIDATE_REMOVAL only

## Next
Convert schema and queries to PostgreSQL in one tested change; update lockfile; run typecheck, tests, build, and PostgreSQL gate before push/deploy.
