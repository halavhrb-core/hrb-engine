# Codex Cloud — Owner + Saudi Data Readiness Handoff

## Mission
Finish the remaining non-production HRB readiness work that cannot be closed from connector-only execution. Do not redo the Sovereign Control Plane package gates: execution 27197 already closed Gate A and Gate B.

## Canonical source
- Repository: `halavhrb-core/hrb-engine`
- Canonical branch: `hrb-phase3-orchestration`
- Current canonical head at handoff: `591a077ca3dd812b33d3f43abb3685982f6b68e4`
- Work only on this handoff branch unless a safe descendant branch is needed: `agent/codex-cloud-owner-saudi-readiness`
- Never merge to main/master or deploy Production as part of this mission.

## Already closed — do not waste compute repeating
Evidence: `docs/operations/evidence/hrb-scp-gates-27197.txt`.
- package SHA256 verified: `9bf90bea4b305626a818460ba6f9f4e9ff48047971c770513a0d3f18ddf71fc1`
- REAL_REPO_INSTALL=PASS
- installed_content_parity=PASS
- REPO_TESTS=PASS: 420/459, 39 skipped
- REPO_TYPECHECK=PASS
- SCP_TYPECHECK=PASS
- SCP_VITEST=PASS: 72/72
- PACKAGE_VERIFY=PASS
- REAL_REPO_ROLLBACK=PASS
- TEMP_POSTGRES_READY=PASS
- MIGRATION_UP=PASS, 10 tables, idempotent
- MIGRATION_DOWN=PASS, remaining_scp_tables=0, idempotent
- temporary DB/worktree removed
- GATE_A=CLOSED
- GATE_B=CLOSED
- PRODUCTION_CHANGED=NO

## Important current defect / release boundary
Execution 27197 recorded:
- `hrb705_live_sha=d78cdbe2f8e5b5bbab6d897b563ccdd0492c4988`
- tested repo SHA was `35bf53a1f7582534051790fe722ecca8fb64e9c7`
- `HRB705_SHA_PARITY=FAIL`
The canonical branch has since advanced to `591a077c...`. Do not deploy merely to make parity green. Determine why production/live is behind and produce an approval-ready deployment plan/evidence only unless explicit production approval exists.

## P0 — platform owner readiness
Target owner identity already defined in the project: `ferad@halavhrb.com`.
Current state in `docs/operations/CURRENT_STATE.md`: owner provisioning is UNVERIFIED/BLOCKED on a privileged n8n execution path; historical execution 27094 predates the corrected wrapper and exited before write because `DATABASE_URL` was unbound.

Tasks:
1. Inspect the current canonical owner-provision implementation and n8n integration. Do not trust execution 27094 as current evidence.
2. Verify owner allow-list + admin-role enforcement, tenant isolation, session creation, logout/expiry behavior and audit logging in code/tests.
3. If the environment has an authenticated official n8n/session/SSH route, attempt the corrected non-secret owner-provision path safely. Never print credentials or reset a password without explicit authority.
4. If actual owner provisioning still requires a human privileged action, do not block the rest of the mission. Produce exactly one minimal `USER_ACTION_REQUIRED` instruction for that action.
5. Do not fabricate personal/company registration fields. Existing repository/server values may be used only when already authoritative. Missing legal/business fields must be represented as required input fields, not guessed.

## P0 — Saudi operational data intake readiness
Goal: make HRB technically ready to receive a Saudi owner's operational/business data safely, without inserting fabricated owner/business data and without claiming regulatory production certification.

Audit and, where safely possible, implement/test the intake contract for at least:
- owner/organization profile
- Saudi identifiers as optional/validated fields where applicable: CR/commercial registration, VAT number, national address components; do not invent values
- branches
- warehouses
- employees/users/roles
- customers and suppliers
- vehicles/drivers
- products/inventory
- projects/services
- shipments/trips
- invoices/accounting opening data where supported
- documents/media metadata

Requirements:
1. Tenant-bound writes only; reject cross-tenant identifiers.
2. RBAC for owner/admin/operator roles.
3. Idempotency/import correlation IDs for bulk intake.
4. Validation with Arabic + English UTF-8 data.
5. Saudi phone/address/date/timezone/currency handling where the existing domain model supports them. Prefer `Asia/Riyadh` and SAR at presentation/default-policy level only when consistent with existing product design; do not rewrite historical data.
6. Audit trail for accepted/rejected imports without logging secrets or unnecessary personal data.
7. No hard-delete of imported business records unless the canonical policy explicitly permits it.
8. File/document intake must enforce size/type/storage authorization boundaries.
9. CSV/XLSX/JSON import: determine what is actually implemented. Do not claim formats supported when they are not. Implement only a bounded safe adapter if it fits the existing architecture and tests; otherwise produce a precise gap manifest.
10. Produce sample schemas/templates containing synthetic placeholders only, never real secrets or invented owner legal data.

## Saudi integrations — truthful readiness only
- ZATCA: keep fail-closed. Verify no fake UUID/submission/status. Do not claim production e-invoicing certification or transmit invoices without official signed adapter/certificate configuration.
- Microsoft OAuth: verify code/config presence without printing secret values. E2E only if environment has authorized credentials.
- Google Maps: verify browser/server separation and failure behavior; never print keys. Do not claim billing/restrictions verified without evidence.
- AI providers (OpenAI/DeepSeek/Claude): tenant-scoped server-side configuration only; E2E only when authorized credentials are already available. Never expose keys.

## Tests to prioritize
Do not rerun expensive already-green suites first. Prioritize the 39 DB-dependent tests previously skipped by creating an isolated disposable test DB/fixture. Then run only targeted suites for changes you make. Run full check/build at the end if source changed.

## Server/readiness evidence
If official SSH/server access is available, READ-ONLY inspect HRB705:
- `/opt/hrb-engine-current`
- `hrb-platform`
- `hrb-frontend`
- `hrb-postgres` readiness without credential output
- `https://hrb.it.com/`, `/login`, `/manifest.json`, `/icon.svg`
- `/m/driver`, `/m/client`, `/dashboard`, `/workspace`, `/command`, `/tasks`, `/live`, `/reports`, `/admin/platform`, `/settings/activity-log`
Do not change live symlink, services, production DB, or production data.

## Deliverable — mandatory before session ends
Do not spend the session only investigating. Before the task ends, create and commit these files on this branch even if some gates remain blocked:

1. `docs/operations/evidence/codex-cloud-owner-saudi-readiness.md`
   - commands/tests run, sanitized evidence, exact PASS/FAIL/BLOCKED status.
2. `docs/operations/SAUDI_DATA_INTAKE_GAP_MANIFEST.md`
   - implemented intake domains, missing endpoints/models/import formats, validation/security gaps, exact next action.
3. `docs/operations/templates/saudi-owner-data-intake.schema.json`
   - machine-readable schema/template using placeholders only; no fabricated legal identifiers or secrets.

If source changes are required, keep them minimal, tested, and on this branch. Commit the deliverables before attempting optional extra work so the session cannot end without a usable artifact.

## Final matrix
Return and record:
`CANONICAL_SHA=`
`HRB705_LIVE_SHA=`
`SHA_PARITY=PASS|FAIL|UNVERIFIED`
`OWNER_CODE_GATES=PASS|FAIL`
`OWNER_PROVISION=PASS|BLOCKED|UNVERIFIED`
`TENANT_ISOLATION=PASS|FAIL|UNVERIFIED`
`RBAC=PASS|FAIL|UNVERIFIED`
`DB_SKIPPED_TESTS=PASS|FAIL|BLOCKED`
`SAUDI_OWNER_SCHEMA=READY|GAPS`
`SAUDI_BULK_INTAKE=READY|GAPS`
`ARABIC_UTF8=PASS|FAIL|UNVERIFIED`
`AUDIT_TRAIL=PASS|FAIL|UNVERIFIED`
`ZATCA_SAFETY=PASS|FAIL`
`MICROSOFT_E2E=PASS|FAIL|BLOCKED|UNVERIFIED`
`MAPS_E2E=PASS|FAIL|BLOCKED|UNVERIFIED`
`AI_E2E=PASS|FAIL|BLOCKED|UNVERIFIED`
`PRODUCTION_CHANGES=NONE`
`USER_ACTION_REQUIRED=NONE|<one exact action>`

Do not announce Production Ready. The mission is to make the repository and evidence approval-ready for owner onboarding and Saudi operational-data intake, while clearly separating technical readiness from external credentials, legal data, and production deployment approval.