# SOURCE MIRROR — HRB Organization / Repository / Branch Audit (PDF)

Original File Library ID: `file_00000000c5f0820a92579c4937e8d085`
Original filename: `HRB_Organization_Repository_Branch_Audit_2026-08-13.pdf`
Document date: 13 August 2026.

This PDF is a separate original reference corresponding to the technical organization audit. It is preserved as its own entry because the user supplied both DOCX and PDF forms.

## Key source statements
- Scope: 4 repositories, 37 branches, n8n workflow paths, PRs and critical issues.
- Percentages/maturity scores are analytical estimates, not Production Ready declarations.
- No single branch is the best source for every layer; selective consolidation is required.
- `hrb-phase3-orchestration` was judged the cleanest operating base in that audit.
- `main` was broader but contaminated by historical operational/archive material and should be used only as a source for unique features after review.
- `agent/financial-readiness-ci-v3` was the strongest isolated finance source in its scope.
- `hrb-backend/agent/fix-ci-startup` was the preferred independent backend/service candidate for document/storage/isolation capabilities.
- Financial-System-Architecture is normative/governance material, not runtime.
- HRB_MASTER_REGISTRY is archive/registry material, not runtime.

## n8n inventory examples preserved by the PDF
The audit lists operational/orchestration/readiness workflows and classifies inactive/legacy/quarantine/manual workflows separately. It explicitly warns not to infer successful execution from workflow existence alone.

Historical examples include:
- Background Job Manager.
- HRB MASTER ORCHESTRATOR.
- Unified AI Task Router.
- Deployment Verification — One Time.
- P0 Evidence and UI Truthfulness.
- Server Agent — Final Readiness Matrix.
- Owner Observer CI Dispatcher.
- One-time unification/preflight/shell-probe workflows.

## Evidence table references
The PDF records references to hrb-backend PRs, the finance architecture main tree, HRB_MASTER_REGISTRY config/docs/code trees, and issues such as GitHub Actions startup failure, disposable PostgreSQL fixture, Microsoft OAuth lifecycle and deployment SHA parity.

## Codex use rule
This PDF mirror is historical corroboration/provenance. Do not use its old workflow status, branch SHAs or maturity percentages as current truth. Prefer current GitHub head and PR #7/live HRB705 evidence.
