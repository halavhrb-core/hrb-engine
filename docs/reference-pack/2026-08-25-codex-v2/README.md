# HRB Codex Reference Pack — 2026-08-25

Purpose: make the eight references readable directly from GitHub so Codex does not depend on cross-account ChatGPT attachment transfer.

## Eight items
1. `01_pasted_final_operational_report.txt` — mirror of the historical `pasted.txt` operational/readiness report.
2. `02_platform_full_governance_2026-08-15.md` — mirror of `HRB_Platform_Full_Governance_Report_2026-08-15.docx`.
3. `03_hrb_linear_recovery_reference.md` — source reference for the original `hrb-linear-recovery.sh`; exact canonical script remains at `scripts/hrb-linear-recovery.sh`.
4. `04_org_repository_branch_audit_docx_mirror.md` — mirror of the DOCX organization/repository/branch audit.
5. `05_org_repository_branch_audit_pdf_mirror.md` — mirror of the separately supplied PDF audit reference.
6. `06_apollo_connector_report_mirror.md` — mirror of the Apollo connector capability/test report.
7. `07_engine_technical_due_diligence_2026-08-11.md` — mirror of the HRB ENGINE technical due-diligence report.
8. `08_current_cross_account_handoff_2026-08-25.md` — current handoff that reconciles historical references with n8n/Manus/provider evidence.

## Important
The binary DOCX/PDF files in the user's ChatGPT File Library are not byte-for-byte uploaded here by this connector. These GitHub files are **readable source mirrors/handoffs** built from the retrieved contents so Codex can read the information immediately.

Historical reports must never override fresher live evidence. Read item 08 and PR #7 before using old SHAs/statuses.

## Current branch
`hrb-phase3-orchestration`

## Evidence bus
PR #7

## Real-data invariant
`REAL_DATA_WRITES=0` until `REAL_DATA_ADMISSION_READY=PASS` and the owner supplies the real source data.
