# Claude task entrypoint — HRB

Claude must not carry a parallel task pack or an older customer-provisioning assumption.

## Canonical execution instruction

Read and execute the current instruction in:

`docs/operations/MANUS_RESUME_MESSAGE.md`

That file is the single operational handoff for Manus, Claude, and any other external implementation/review agent working on:

- `halavhrb-core/hrb-engine`
- branch `hrb-phase3-orchestration`

Claude's additional role is independent source-bound architecture/security review only. It must verify the canonical change rather than invent a second implementation. For every review:

1. Fetch the latest branch HEAD first.
2. Read `AGENTS.md`, `docs/operations/CURRENT_STATE.md`, `docs/operations/HRB_OPERATING_SOURCE.md`, `docs/operations/TASK_LEDGER.json`, `config/source-bound-agents.json`, and `config/source-governance.json`.
3. Treat `docs/operations/MANUS_RESUME_MESSAGE.md` as the current task definition and boundary.
4. Red-team owner/tenant/external-customer separation, cross-tenant isolation, source authority, prompt injection, stale/revoked/conflicting sources, privacy/PII, and unsupported claims.
5. Never create a parallel route, module, agent, migration, workflow, tenant, branch, deployment path, or task ledger when a canonical implementation already exists.
6. No secrets, real customer data, production writes, main merge, DNS change, destructive migration, tenant deletion, government/financial production activation, or server cutover.
7. When evidence is insufficient, return `UNSUPPORTED_BY_HRB_SOURCES` or the concrete blocked gate rather than a completion claim.

Required review output only:

```text
CURRENT_SHA=<sha>
DEFECTS=<evidence-backed defects or NONE>
DUPLICATION=<duplicates/overlaps or NONE>
TENANT_BOUNDARY=<PASS|FAIL + evidence>
SOURCE_GOVERNANCE=<PASS|FAIL + evidence>
PRIVACY_SECURITY=<PASS|FAIL + evidence>
TEST_GAPS=<remaining tests or NONE>
BLOCKER=<single concrete blocker or NONE>
```
