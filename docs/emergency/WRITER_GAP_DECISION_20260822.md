# Writer gap decision — 2026-08-22

Canonical SHA: `c289f6fc2de67c588d4e1dcdc856514243f59289`

The rescued routers are not safe merge candidates. The canonical branch already supersedes old RBAC, organization/tenant, accounting approval, and document-analysis patterns with tenant-scoped/fail-closed implementations.

A read-only scan of the canonical ref proved two genuine capability gaps:

- `reconciliation_items` exists in migration/schema and is read by `auditReadiness`, but there is no current server writer/mutation for it.
- `pending_events` exists in migration/schema and is read by `auditReadiness`, but there is no current server writer/mutation for it.

Therefore the final consolidation must implement new current-schema, tenant-scoped writers instead of copying the rescued `reconciliation.ts` or `pendingEvents.ts`, both of which use legacy field contracts and `tenantId ?? 1` fallbacks.

Classification:
- rescued `rbac.ts`: SUPERSEDED_SECURITY_DO_NOT_MERGE
- rescued `organizations.ts`: SUPERSEDED_BY_TENANTS_MODULES_DO_NOT_MERGE
- rescued `approvals.ts`: SUPERSEDED_BY_DOMAIN_APPROVALS_DO_NOT_MERGE
- rescued `documentExtractions.ts`: SUPERSEDED_BY_ACCOUNTING_AI_INGESTION_DO_NOT_MERGE
- rescued `reconciliation.ts`: LEGACY_SCHEMA_REFERENCE_ONLY; rebuild safe writer
- rescued `pendingEvents.ts`: LEGACY_SCHEMA_REFERENCE_ONLY; rebuild safe writer
- rescue inventory/manifests: EVIDENCE_ONLY_PRESERVED_IN_RESCUE
- `e3-orchestration`: UNCLASSIFIED_NON_RUNTIME_PENDING_INSPECTION

Pinned full core gate execution 27533 on the canonical SHA passed 531 tests with `CORE_GATE=PASS`, disposable restored PostgreSQL, and no production switch.