# HRB Security & Saudi Data Readiness Closure — 2026-08-16

## Decision

**NOT PRODUCTION-READY YET.** Existing SCP integration gates are closed, but production readiness remains gated by credential rotation/history remediation, current HRB705 SHA parity, owner provisioning, external E2E integrations, and operational/legal approvals.

## Verified completed engineering gates

Evidence `docs/operations/evidence/hrb-scp-gates-27197.txt` records:
- REAL_REPO_INSTALL=PASS
- repository tests 420 passed / 39 skipped DB-dependent
- SCP tests 72/72 PASS
- repository and SCP typecheck PASS
- package verify PASS
- rollback PASS
- disposable PostgreSQL ready
- migration UP PASS (10 tables)
- migration DOWN PASS (0 remaining SCP tables)
- temporary DB/worktree removed
- PRODUCTION_CHANGED=NO

## P0 finding remediated on this branch

Tracked credential-bearing artifacts existed in the source tree. This branch removes from HEAD:
- `.env`
- `.env.production`
- `.env.bak-secrets-20260726T205026Z`
- `.ssh/manus_temp`
- `.ssh/manus_temp.pub`
- `.ssh/authorized_keys`

`.gitignore` is hardened to exclude `.ssh/`, environment files, private key/certificate/keystore formats, and credential/secrets patterns.

**Important:** removal from HEAD does not remove historical Git exposure. Any credential/key that was ever valid MUST be treated as potentially exposed, revoked/rotated at its issuing system, and Git history must be remediated using an approved coordinated procedure before production approval. Do not print old values while rotating.

## Legal data admission / tenant isolation

The server has a central legal admission implementation in `server/_core/legalDataAdmission.ts`, with default fail-closed behavior unless explicitly admitted. `server/_core/trpc.ts` also closes named legacy real-data route families until tenant query isolation is proven. This is a useful technical control, not legal certification.

Before accepting real Saudi customer/subscriber data, prove with automated tests that every write-capable business route is either:
1. tenant-isolated and subject to legal admission; or
2. deliberately fail-closed.

No route may rely on UI-only restrictions.

## Saudi compliance baseline

Production approval must maintain a traceable control matrix against the applicable Saudi requirements, including at minimum:
- Saudi Personal Data Protection Law (PDPL) and Implementing Regulations;
- rules for transfer of personal data outside the Kingdom when applicable;
- controller/processor obligations, data-subject rights, purpose limitation, minimum necessary data, retention/destruction, disclosure controls, incident handling, and privacy notices;
- applicable National Cybersecurity Authority controls, including Data Cybersecurity Controls and, where applicable, Essential Cybersecurity Controls / Cloud Cybersecurity Controls or private-sector controls.

Engineering evidence supports controls but does not substitute for legal/compliance approval or required registrations/appointments.

## Remaining release blockers

### P0
- Revoke/rotate every credential or SSH key that may have been committed historically.
- Remediate Git history through an approved coordinated history-rewrite process if required; notify all clone/worktree owners before rewriting history.
- Prove secret scanning on the complete reachable history and release artifact.
- Prove current GitHub approved SHA == HRB705 deployed SHA. Prior evidence records parity FAIL.
- Complete privileged Ferad platform-owner provisioning and E2E session proof without exposing credentials.
- Run the 39 previously skipped DB-dependent tests against an isolated fixture and obtain PASS or documented justified exceptions.
- Prove all real-data write routes enforce tenant isolation + legal admission or fail closed.

### P1
- Microsoft OAuth E2E: login/callback/session/logout/expiry/tenant isolation.
- Google Maps browser/server key E2E and restriction evidence without revealing keys.
- Required AI providers E2E through tenant-scoped server-side configuration.
- Backup/restore drill, recovery objectives, monitoring/alerting, incident-response runbook and support escalation evidence.
- Rate limiting / abuse protection / upload validation / malware scanning evidence for customer intake paths.
- ZATCA must remain fail-closed until official signed/certificate-backed integration is configured and tested.

## Customer problem-resolution readiness

Before commercial intake, demonstrate an end-to-end isolated tenant scenario:
1. create/provision customer tenant;
2. owner/admin access under least privilege;
3. ingest only approved minimum data;
4. create a customer issue/task;
5. attach permitted documents through validated storage flow;
6. process/assign/escalate with immutable audit evidence;
7. use AI only through tenant-scoped providers with secret-safe logging;
8. produce resolution and customer-visible status;
9. exercise export/correction/deletion/anonymization/retention workflow as applicable;
10. prove another tenant cannot read, enumerate, update, export, presign, or infer that data.

## Release rule

Do not label HRB `PRODUCTION_READY`, do not ingest real subscriber/customer data, and do not deploy this closure to production until all P0 items are evidenced PASS and the responsible legal/security/operations owners approve the applicable Saudi control matrix.
