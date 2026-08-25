# SOURCE MIRROR — HRB ENGINE Technical Due Diligence — 2026-08-11

Original File Library ID: `file_00000000d78882469f81b709bf5ea2f5`
Original filename: `HRB_ENGINE_Technical_Due_Diligence_2026-08-11.docx`
Document snapshot: 11 August 2026.

## Reference state recorded by the document
- Repository: `halavhrb-core/hrb-engine`
- Execution branch: `hrb-phase3-orchestration`
- Recorded branch head: `35a86507ccf520c6ec24b4f1eacb994069181d38`
- Recorded deployed SHA: `63aa6992bc02821e015cc2f4dc038f93493b999a`
- Server/domain: HRB705 / `https://hrb.it.com`
- Database: PostgreSQL only.
- PR: Draft PR #7, open/unmerged at snapshot time.

## Source conclusion
The source classifies HRB as a real technical asset with a partially running production path, not a mockup, while explicitly rejecting a claim of complete commercial SaaS readiness before closing tenant isolation, client journey, external integrations, full testing, operations, backup/restore and real-customer proof.

## Evidence grades used by the source
A — deployed and proven within evidence scope.
B — implemented in code/tests but not deployed/E2E.
C — isolated candidate/package not connected to canonical runtime.
D — UI/structure without proven data cycle.
E — architecture/plan.

## Architecture recorded
- Frontend: React/Vite/Wouter/React Query/Radix/Tailwind.
- Backend: Node/Express/tRPC/Zod.
- Data: PostgreSQL + Drizzle migrations.
- Storage/audio: S3-compatible/presigned URLs, production configuration/E2E still required at that snapshot.
- Identity: sessions/RBAC + Microsoft OIDC/PKCE, Microsoft external configuration still open.
- Maps: split browser/server Google Maps keys with live E2E still open.
- Automation: internal n8n workflows, execution evidence incomplete in that snapshot.
- Operations: HRB705 + systemd + Caddy + release/rollback.

## Security / tenant findings from source
The report highlights a move toward server-side tenant membership and rejection of client-supplied tenant identity, but explicitly rejects an older claim that `tenant_id=1` proved multi-tenant isolation. It requires negative cross-tenant tests for every relevant router before real data acceptance.

## Operational findings in source
Historical images/logs documented a proxy-port issue where Caddy sent API traffic to the wrong upstream (8001) while production Node served on 3101. After correction, protected API returned 401 instead of 404, proving the request reached the protected app in that historical session. The source warns this evidence is time-bound and not proof of later heads.

## Major gaps listed in source at snapshot time
- no full cross-tenant closure proof;
- Microsoft Login not complete E2E;
- Google Maps browser/server E2E incomplete;
- strongest financial candidate remained isolated from main runtime;
- no production ZATCA/bank/government connection;
- full test suite constrained by missing disposable PostgreSQL fixture in some runs;
- no recent complete backup/restore drill in that snapshot;
- no independent human penetration/security/legal/accounting signoff;
- GitHub Actions startup/billing issues;
- no proven full commercial customer journey.

## 30-day direction in source
- freeze one truth/SHA and reconcile branch/deployed state;
- create isolated PostgreSQL test fixture and run full suite;
- inventory every tRPC procedure and close public business routes;
- complete Microsoft/Maps E2E without exposing keys;
- choose one financial path and avoid duplicate truth;
- complete one end-to-end logistics/customer journey with synthetic then authorized data;
- execute restore drill, load/mobile/network-outage tests;
- obtain independent human reviews for architecture/security/DB/accounting/PDPL/QA.

## Freshness rule
This due-diligence report is historical context. Current branch head, current PR #7 evidence, and current HRB705/hosting state override its old SHAs and operational conclusions.
