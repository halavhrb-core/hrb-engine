# HRB continuity and ONYX pilot acceptance (P0)

Status: REVIEW_ONLY — no production deployment, customer admission, service cancellation or firewall modification is authorized by this document.

## Preserve before consolidation

- Keep all existing application modules, subscriptions, credentials, configuration, backups, and data volumes intact. Freeze new optional purchases; do not cancel a working dependency until its replacement and rollback have been verified.
- Existing canonical branch: hrb-phase3-orchestration. Identify the actual deployed commit, service manager, Node runtime and container image before selecting deployment path. The root Python Dockerfile is not proof of the canonical Node/Express runtime.
- Reuse scripts/hrb705-readonly-readiness.sh and existing PostgreSQL dump/restore scripts. Preserve Redis/NATS durable state, n8n workflows and encryption key, S3/MinIO objects and metadata, and application configuration in encrypted, restricted backup storage. Verify a separate isolated restore; a dump alone is not sufficient.
- Run python3 scripts/hrb-runtime-topology-audit.py --self-test locally. On the authenticated target host, supply actual container names using --role app=NAME --role postgres=NAME --role redis=NAME --role n8n=NAME --role minio=NAME. Missing roles or absent healthchecks are REVIEW/UNVERIFIED, not proof of failure. The probe is read-only and does not authorize cutover.

## P0: existing customer ERP continuity

- Preserve the customer's ONYX ERP/Oracle installation, license/terminal entitlement and existing electronic invoicing service. Do not replace accounting, invoice issuance or tax submission.
- Keep customer scope separate from every other HRB tenant. Customer contract, identifiers, payment records, passwords and real data must remain in the authorized restricted document store, not this repository.
- Obtain from the authorized customer and vendor: signed acceptance/install date, activation evidence, support/training entitlements, official supported interface, export schema or API, license permission, dedicated read-only access and test dataset.
- Use docs/integrations/ACCOUNTING_INTEGRATION_CONTRACT.md as canonical integration lifecycle. First use synthetic fixtures or approved non-personal sample exports. Read-only imports only after explicit customer/vendor approval and HRB real-data gate; stage, validate and reconcile product IDs, stock, sales, tax and totals before promotion.
- No direct writes to Oracle, no changes to ONYX configuration, no ZATCA invoice submission from HRB, no replication or distribution of vendor software, and no production customer data sent to external AI providers without separately approved data-processing controls.
- Protect vendor backup requirement with customer-approved offline/disconnected backup plus tested recovery; do not assume an HRB database dump covers ONYX.

## Independence acceptance

1. Record host and release identity; inspect published ports and firewall rules (including Docker chains, IPv4/IPv6), confirm private admin access and external denial. Do not change ingress until a recovery path and maintenance window exist.
2. Verify automatic restart on an isolated replica first. Reboot production only in an approved window after tested recovery.
3. Test a real authorized non-sensitive task from phone while desktop is off. Do not make the desktop a production dependency.
4. Verify committed PostgreSQL job/outbox before acknowledging submission; worker retries must be bounded and idempotent. Airplane-mode and reconnect tests must show one task, durable result, and no duplicated effect. Offline client drafts synchronize when connectivity and platform scheduling permit.
5. Simulate approved provider errors in staging without revoking live credentials. Fail over only to permitted providers and data scopes; preserve audit, deadlines, and spending limits. Do not retry an uncertain external write without reconciliation.

## Release and cancellation gate

Keep production changes blocked until each relevant evidence receipt identifies environment, SHA, timestamp, result, reviewer, and rollback. Record unavailable or unverified evidence honestly. No data loss claim is valid without a verified restore and cutover reconciliation. No customer production write, new subscription purchase or cancellation is performed by this branch.
