# HRB Real-Data Admission — Saudi Engineering Baseline

Date: 2026-08-25  
Branch: `hrb-phase3-orchestration`  
Scope: owners, renters, customers, and inventory  
Invariant: `REAL_DATA_WRITES=0` until every admission gate below passes.

## Status and meaning

This document is an engineering control baseline, not a legal opinion or a claim of regulatory certification. HRB must obtain the controller's approved legal basis, notices, retention schedule, processor terms, incident process, and any sector-specific approvals before admitting personal data.

The canonical legal admission middleware already fails closed when organization verification, entitlement, privacy notice, DPA, retention policy, incident response, tenant-isolation revision, or residency review is missing. Migration `0028_owner_renter_domain.sql` adds the missing Owner / Renter-person / Property / Unit / Ownership / Lease domain without replacing the existing platform or ingestion core.

## Official Saudi sources used

- SDAIA/DGP, *Guide to the Saudi Personal Data Protection Law for Controllers and Processors*:  
  https://dgp.sdaia.gov.sa/wps/portal/pdp/knowledgecenter/details/PDPLCP/
- National Cybersecurity Authority, *Essential Cybersecurity Controls 2-2024*:  
  https://cdn.nca.gov.sa/api/files/public/upload/86e09090-44e4-481f-bc28-355673607654_ECC--2024-EN.pdf
- Ejar, *Registering and Documenting the Residential Rental Contract*:  
  https://www.ejar.sa/en/service/355294
- Saudi Business Platform, *Commercial Registration Extract / Commercial Certificate*:  
  https://business.sa/en/eservices/details/f33a22ce-ffed-4bb5-1056-08dd6aa698b2

## Controls implemented in HEAD

1. Real-data routes use server-derived `tenant_id`; request bodies cannot establish tenant authority.
2. The legal-data gate is mandatory before owner/renter and inventory mutations.
3. Saudi identity, ownership-evidence, and Ejar contract references are stored as SHA-256 values; only optional last-four display hints persist.
4. An `ACTIVE` lease requires an Ejar-sourced, certified contract and verified owner/renter parties.
5. Composite tenant foreign keys bind unit, property, ownership, owner, renter, and lease relationships to the same tenant.
6. Duplicate/archive states are explicit; active and archived records cannot share ambiguous timestamps.
7. Active-lease overlap is rejected transactionally and included in reconciliation.
8. Existing audit recording receives create events without including plaintext identity, mobile, or contract references.
9. Legacy employee, spare-parts, and invoice list endpoints now require legal admission and explicit tenant predicates.
10. Synthetic E2E uses `example.invalid` identities and deletes its business fixtures; it never represents synthetic rows as real.

## Gates required before any real-data write

| Gate | Required evidence |
|---|---|
| VPS | Namecheap VPS is `ACTIVE`; no reinstall, OS, DNS, or destructive action |
| Runtime | systemd/Caddy/listeners/local and public health are live |
| SHA parity | deployed SHA equals current canonical branch HEAD |
| PostgreSQL | live service and all canonical migrations, including `0028`, pass |
| Backup | a current backup receipt exists |
| Restore | backup restores successfully into a separate disposable database |
| CI | typecheck, tests, build, migration UP, and disposable rollback pass |
| Access control | RBAC and protected API tests pass |
| Isolation | cross-tenant read/write/inference tests pass with leak count zero |
| Owner/renter | synthetic owner → property → unit → renter → ownership → certified lease → read-back → reconciliation → rollback passes |
| Inventory | existing ingestion and tenant-isolated inventory paths pass; no rebuild |
| Privacy governance | approved privacy notice, lawful basis, RoPA, minimization, retention, rights handling, DPA, incident response, and residency/cross-border review |
| Security operations | least privilege, privileged MFA decision, patch/vulnerability review, logging, backup/restore test, and incident responsibilities |
| P0 | no open P0 security finding |

## First real batch protocol

Only after `REAL_DATA_ADMISSION_READY=PASS`:

1. Receive data through an approved protected channel; never Git, PR comments, chat logs, or source files.
2. Classify and validate each field; reject unneeded, malformed, unverifiable, or prohibited data.
3. Verify tenant and organization; verify owner/renter contract facts against the approved Ejar/business process.
4. Map a limited batch only.
5. Take a backup and preserve a rollback path.
6. Write the limited batch.
7. Read back under the same tenant and attempt a cross-tenant read from a second tenant.
8. Reconcile counts, relationships, duplicate rules, audit receipts, and inventory quantities.
9. Stop on any mismatch. Expand to later batches only after the first receipt passes.

## Data handling prohibitions

- No real national ID, Iqama, mobile, bank, Ejar contract, title-deed, customer, or stock file in GitHub.
- No plaintext secret, `.env`, `DATABASE_URL`, token, or authorization header in evidence.
- No claim that HRB internally certifies an Ejar contract.
- No production restore test.
- No real-data seed, demo fallback, fabricated customer, or fabricated inventory quantity.
- No live write while `REAL_DATA_WRITES=0`.
