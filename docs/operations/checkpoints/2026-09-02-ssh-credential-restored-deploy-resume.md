# HRB705 SSH credential restored — deployment resume

Date: 2026-09-02

Canonical repository: `halavhrb-core/hrb-engine`
Canonical branch: `hrb-phase3-orchestration`
Server: `HRB705`
Production URL: `https://hrb.it.com`
Database: PostgreSQL only

The owner reports that the existing n8n `SSH Password account` credential was updated with the new HRB705 root credential and tested successfully outside the deployment workflow. No secret value is recorded here.

This checkpoint deliberately re-enters the existing canonical GitHub-push deployment path only. It does not create an alternate repository, branch, domain, database, runtime, or deployment pipeline.

Required receipt before closure:
- backup PASS;
- canonical preflight PASS;
- exact remote/deployed SHA parity;
- PostgreSQL ready;
- `hrb-platform` and `hrb-frontend` active;
- public root and login reachable;
- public bundle matches the deployed release;
- critical SPA routes smoke-tested;
- rollback guard armed and no rollback required on success.

The target architecture remains one visible HRB runtime behind `hrb.it.com`, one canonical source branch, and one PostgreSQL production database. Legacy/alternate runtime material is diagnostic-only until unique capabilities are classified and absorbed into the canonical runtime.

## Canonical trigger verification

The canonical n8n deployment workflow error path was hardened to emit a deterministic, secret-free receipt when its SSH node fails before stdout. This checkpoint intentionally uses the real GitHub push trigger so that publication is tested through the same event path future HRB changes will use, rather than only through an MCP/manual invocation.

The workflow was explicitly unpublished and republished after the credential update to refresh its production GitHub webhook registration. This commit is the post-registration trigger probe.

Success is recognized only when the resulting receipt proves the new branch SHA was deployed and the public bundle, services, PostgreSQL, routes, and deployed SHA all pass their canonical gates.
