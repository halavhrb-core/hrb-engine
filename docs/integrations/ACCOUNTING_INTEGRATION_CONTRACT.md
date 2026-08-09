# HRB Accounting and ERP Integration Contract

Status: REQUIRED_BASELINE

## Objective

Allow a Saudi business to retain its existing accounting, ERP, inventory, or point-of-sale system while HRB operates as a governed orchestration and intelligence layer above it.

## Supported integration patterns

1. Official REST, SOAP, GraphQL, or vendor SDK.
2. Signed webhooks with replay protection.
3. SFTP or encrypted object-storage exchange.
4. Approved CSV, Excel, XML, JSON, or fixed-width import/export with schema validation.
5. Read-only database view or replication user with explicit table/column allowlists.
6. Message bus or event stream.
7. Approved RPA as a last resort, isolated from credentials and prohibited from bypassing audit or authorization.

## Connector lifecycle

DISCOVERED -> DOCUMENTED -> SANDBOXED -> MAPPED -> READ_ONLY_VERIFIED -> RECONCILED -> WRITE_DRY_RUN -> WRITE_APPROVED -> ACTIVE -> SUSPENDED/REVOKED

## Mandatory controls

- Tenant-scoped connector identity and least privilege.
- Secrets stored server-side and never returned to browsers or logs.
- Separate test and production credentials.
- Idempotency key on every import, export, and write.
- Signed webhook verification, timestamp window, nonce/replay protection.
- Canonical mapping version and source-system record identifiers.
- Currency, tax, branch, warehouse, account, cost-center, customer, supplier, product, and document-number mappings.
- Opening-balance and cutover controls.
- Conflict detection and explicit source-of-truth ownership per field.
- Reconciliation totals before and after synchronization.
- Compensating action or rollback reference for every write batch.
- Full audit evidence without storing raw secrets.
- Personal-data minimization, retention, residency, and external-processing review.
- Rate limits, retry limits, circuit breaker, dead-letter queue, and operator alert.

## Saudi products such as Al-Shamel

`الشامل للمؤسسات` and `الشامل للشركات` are connector candidates, not assumed integrations. HRB must first obtain the exact vendor, product version, official API or export specification, supported database/interface, licensing permission, sandbox or test company, field dictionary, and credentials. No scraping, password sharing, database guessing, unsupported direct writes, or reverse engineering is permitted.

## Canonical transaction model

Each imported business record must include:

- tenant_id
- source_system
- source_record_type
- source_record_id
- source_version or updated_at
- canonical_entity_type
- canonical_entity_id
- mapping_revision
- idempotency_key
- payload_hash
- classification
- processing_purpose
- imported_at
- reconciliation_status
- audit_reference

## First-customer policy

The first customer pilot starts read-only. Bidirectional accounting writes remain disabled until sample exports are mapped, totals reconcile, duplicate/replay tests pass, tenant isolation passes, and an authorized customer administrator approves the cutover. ZATCA and banking production integrations remain excluded from this phase.
