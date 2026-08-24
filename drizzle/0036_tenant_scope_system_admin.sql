-- 0036: Tenant-scope the system-admin contract and source-registry keys.
--
-- The application now predicates every ILM, DLQ, sensitive-audit and system-
-- contract operation by the authenticated tenant. system_contracts also needs
-- a composite key so two tenants can use the same local contract identifier
-- without an upsert touching the other tenant's row. source_registry likewise
-- needs a tenant-local source identifier.
--
-- Forward migration is safe for existing data because the former global unique
-- keys guarantee that the new composite keys cannot encounter duplicates.
-- Rollback strategy: roll back the application only and retain these broader
-- composite keys. Recreating global keys after per-tenant writes would be
-- destructive and is therefore intentionally not automated.

BEGIN;

ALTER TABLE system_contracts
  DROP CONSTRAINT IF EXISTS system_contracts_contractid_unique;

DROP INDEX IF EXISTS system_contracts_contractid_unique;

CREATE UNIQUE INDEX IF NOT EXISTS system_contracts_tenant_contract_uq
  ON system_contracts (tenantid, contractid);

ALTER TABLE source_registry
  DROP CONSTRAINT IF EXISTS source_registry_source_id_key;

ALTER TABLE source_registry
  DROP CONSTRAINT IF EXISTS source_registry_source_id_unique;

DROP INDEX IF EXISTS source_registry_source_id_key;
DROP INDEX IF EXISTS source_registry_source_id_unique;

CREATE UNIQUE INDEX IF NOT EXISTS source_registry_tenant_source_uq
  ON source_registry (tenant_id, source_id);

COMMIT;
