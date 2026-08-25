# SOURCE MIRROR — HRB Organization / Repository / Branch Audit (DOCX)

Original File Library ID: `file_00000000d3d0820aac04dd61e25ab390`
Original filename: `HRB_Organization_Repository_Branch_Audit_2026-08-13.docx`
Document date: 13 August 2026.

## Scope stated by the source
Technical audit of the HRB organization covering repositories, branches, files, services, n8n, CI/CD and consolidation planning. The report explicitly warns that its percentages are analytical within source scope and are not `Production Ready` claims.

## Governing architectural conclusion
The source says no single branch contains the best implementation of every layer. It recommends selective consolidation rather than wholesale merging.

### hrb-engine
- Best balanced/clean operating base in the source: `hrb-phase3-orchestration`.
- `main` contains wider functionality but was considered contaminated by historical environment/SSH/backup/output/archive material and should not be used wholesale as a clean base.
- Strong financial candidate existed in `agent/financial-readiness-ci-v3`; the report treats it as a source for finance DB/tests, not as authority to create a second parallel product runtime.

### hrb-backend
- Stronger for independent backend/document/storage/tenant-isolation functions.
- Preferred branch in that audit: `agent/fix-ci-startup`.
- Recommended as a separate service behind API contracts rather than copied wholesale into hrb-engine.

### Financial System Architecture
- Normative/architecture/governance authority rather than runtime.
- Contains governance, schema-contract, backup/recovery, access-governance and isolation requirements intended to become policy-as-code/tests/branch protections/DB assertions.

### HRB_MASTER_REGISTRY
- Archive/registry role only, not runtime source of truth.
- Historical report flagged tracked environment/archive duplication risks and recommended archive-only treatment after secret/history cleanup.

## Branch findings preserved from the report
- `hrb-phase3-orchestration`: operating candidate/base, broad frontend + tRPC/Auth/Tenant/AI/Monitoring/financial subtree.
- `main`: wider unified source, but feature-extraction source only, not a wholesale clean production base.
- Manus export/unified branches: sources for unique UX/UI/features after provenance/security review, not automatic merge targets.
- Financial v3: strongest finance source for DB/tests within its isolated scope.
- Backup/legacy branches: snapshots or archival references, not normal forward-progress branches.

## n8n findings in the source
The report inventories orchestration/workflow roles and repeatedly states that workflow existence/metadata does not prove successful live execution. It identifies readiness/verification/orchestration workflows, including historical deployment verification and read-only capacity paths.

## Evidence references recorded in the source
The report references PRs and issues including:
- hrb-engine PR #7 — current operational/financial integration draft at the time.
- hrb-engine PR #13 — isolated financial readiness v3.
- issues for Actions startup failure, PostgreSQL disposable fixture, Microsoft OAuth lifecycle, deployment SHA parity.

## Use rule for Codex
Treat this as historical architecture/provenance evidence. Do not resurrect old branches blindly. Compare any unique delta against current `hrb-phase3-orchestration` before reuse. Current branch head and live PR #7 evidence override historical branch SHAs and maturity scores.
