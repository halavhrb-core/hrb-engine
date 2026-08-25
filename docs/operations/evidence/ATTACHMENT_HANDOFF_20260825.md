# HRB Attachment Handoff — 2026-08-25

Purpose: make the important evidence from ChatGPT attachments visible to any Codex/agent that can read the canonical GitHub branch, without relying on cross-chat attachment transfer.

Canonical repository: `halavhrb-core/hrb-engine`
Canonical branch: `hrb-phase3-orchestration`

## 1) `pasted.txt` — historical final infrastructure/readiness report

Source attachment was available in the originating chat, but not automatically visible in another ChatGPT account.

Key recorded state from that attachment:

- `hrb-platform`: PASS at the historical checkpoint.
- `hrb-frontend`: PASS at the historical checkpoint.
- PostgreSQL: PASS.
- Public tables: 92.
- Schema gates: PASS.
- Unauthenticated protected API returned HTTP 401.
- S3/MinIO upload/read/delete: PASS.
- NATS: ACTIVE/HEALTHY.
- Tracked sensitive environment key scan: 0 findings.
- Migration 0025: VERIFIED_IN_SCHEMA.
- Microsoft OAuth E2E: pending evidence at that checkpoint.
- Google Maps E2E: pending evidence at that checkpoint.
- Tenant Isolation E2E: pending evidence at that checkpoint.
- Real-data admission remained CLOSED at that checkpoint.

Important: this is historical evidence and MUST NOT override fresher live/runtime evidence.

## 2) `HRB_Platform_Full_Governance_Report_2026-08-15.docx`

The attachment records a governance/review snapshot dated 2026-08-15. It states that the platform was already in an advanced operational state and should not be rebuilt. It distinguishes `code exists`, `tested`, `deployed`, and `E2E proven` states.

Important conclusions from that report:

- Canonical repository: `halavhrb-core/hrb-engine`.
- Canonical operating branch: `hrb-phase3-orchestration`.
- PostgreSQL is the database architecture.
- Tenant/RBAC, owner pages, deployment paths and n8n orchestration existed but required live evidence per gate.
- Microsoft OAuth code existed but required exact Entra configuration and callback/session E2E proof.
- Google Maps code used separate browser/server keys and required live probes.
- Historical owner/tenant bootstrap had failed on `DATABASE_URL` unbound and required a single idempotent verified run rather than rebuilding.
- Historical Manus work was already merged into the canonical repository; Manus export branches were not ahead of the canonical branch.
- The report explicitly warns against duplicate workflows, rebuilding completed work, force pushes, fake readiness claims, and using old SHA evidence as current truth.

Important: this document is also historical. Current GitHub HEAD and current HRB705 runtime evidence take precedence.

## 3) `hrb-linear-recovery.sh`

This file IS already present in GitHub at:

`scripts/hrb-linear-recovery.sh`

Therefore no attachment transfer is required for Codex to read it.

The script provides one canonical recovery/readiness entry point with actions including:

- `preflight`
- `verify`
- `backup`
- `restore-test`
- `readiness`
- `bundle`

Its safety contract explicitly avoids production deploy/restart/migration and avoids printing secrets.

## 4) Apollo connector report

Attachment: `تقرير اختبار موصل Apollo وملخص الإمكانات.pdf`

Important evidence from the report:

- Apollo authentication/account read: PASS.
- Team/account reads: PASS.
- Current account state: 0 contacts, 0 lists, 0 sequences.
- ICP is not configured.
- External organization search requires additional authorization.
- No contacts/accounts were created or modified and no sequence/message was sent during the test.
- Apollo external discovery is NOT a blocker for HRB core runtime/data-admission readiness unless that external marketing capability is specifically required.

## 5) Current handoff rule

Any new Codex/agent should:

1. Read current `hrb-phase3-orchestration` HEAD first.
2. Read PR #7 and the newest files under `docs/operations/evidence/`.
3. Treat this handoff as attachment visibility only, not as current live truth.
4. Prefer current HRB705 runtime/deployed-SHA evidence over historical reports.
5. Do not repeat Manus/Codex work that is already committed and evidenced.
6. Keep `REAL_DATA_WRITES=0` until the owner supplies real data and `REAL_DATA_ADMISSION_READY=PASS` has been proven.

## 6) Attachment transfer limitation

ChatGPT attachments from one account/session are not guaranteed to appear in another account/session. GitHub is therefore the shared handoff channel for HRB. This file exists specifically so another Codex can see the important evidence without requiring the original attachments.
