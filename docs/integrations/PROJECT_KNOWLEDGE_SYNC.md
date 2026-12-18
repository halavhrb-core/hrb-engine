# Project Sync / Knowledge Sync

This module is the canonical ingestion contract for project-scoped knowledge in HRB.

## Identity and isolation
Every event carries tenant_id (server context), client_id, project_id, source, source_id, and event_id.
Database uniqueness on event_id and source identity makes replay idempotent. No event may be reassigned across projects after acceptance without an audited reconciliation.

## Factory pilot
Client: مؤسسة شموخ الوادي
Project: مصنع البخور
ChatGPT material is accepted only when its project association is verified. Material associated with Najran, home, legal, vehicles, or agriculture is excluded. Ambiguous material remains `unverified` and must not be promoted into the verified project corpus.

## Storage policy
Git stores code, schemas, Markdown/JSON metadata and version history. Large binaries remain in HRB object storage; HRB/Git records keep file_id, SHA-256 hash, storage_url and content_type.

## Ingestion boundary
The adapter accepts the schema in `contracts/project-sync-event.schema.json`. Authentication, signature verification, timestamp/nonce replay protection, rate limits, and tenant authorization are mandatory before production exposure.

ChatGPT Projects must not be treated as having a webhook/API unless an official supported interface is available. Until then, the ChatGPT adapter remains a boundary adapter and backfill/import uses exported or otherwise officially accessible project material.

## Delivery guarantees
- idempotency: tenant + event_id and source identity unique keys
- deduplication: SHA-256 indexed per tenant/project
- retries: attempt_count + existing HRB dead_letter_queue
- audit: project_sync_audit with correlation_id
- loop prevention: event_id and source are preserved end-to-end
