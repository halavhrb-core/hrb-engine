-- TASK 7: Source Ingestion & Version Store
-- Non-destructive, idempotent PostgreSQL migration
-- Policy: HRB_SOURCE_BOUND_V1

BEGIN;

CREATE TABLE IF NOT EXISTS source_registry (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id VARCHAR(128) NOT NULL UNIQUE,
  tenant_id VARCHAR(64) NOT NULL,
  owner_id INTEGER NOT NULL,
  classification VARCHAR(50) NOT NULL,
  purpose TEXT NOT NULL,
  tags TEXT NOT NULL,
  current_version INTEGER DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  storage_path VARCHAR(500),
  mime_type VARCHAR(100),
  file_size_bytes INTEGER,
  created_at BIGINT NOT NULL,
  verified_at BIGINT,
  revoked_at BIGINT,
  expires_at BIGINT
);

CREATE TABLE IF NOT EXISTS source_versions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id VARCHAR(128) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  version INTEGER NOT NULL,
  sha256 VARCHAR(64) NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  file_size_bytes INTEGER,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  change_description TEXT,
  created_by INTEGER NOT NULL,
  created_at BIGINT NOT NULL,
  verified_at BIGINT,
  verified_by INTEGER,
  rejected_at BIGINT,
  rejection_reason TEXT,
  superseded_at BIGINT,
  superseded_by_version INTEGER
);

CREATE TABLE IF NOT EXISTS source_gate_results (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id VARCHAR(128) NOT NULL,
  version INTEGER NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  gate_id VARCHAR(30) NOT NULL,
  status VARCHAR(10) NOT NULL,
  detail TEXT,
  evaluated_at BIGINT NOT NULL,
  evaluated_by VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS source_audit_log (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id VARCHAR(128) NOT NULL,
  tenant_id VARCHAR(64) NOT NULL,
  action VARCHAR(30) NOT NULL,
  version INTEGER,
  performed_by INTEGER NOT NULL,
  detail TEXT,
  correlation_id VARCHAR(20),
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_source_registry_tenant ON source_registry(tenant_id);
CREATE INDEX IF NOT EXISTS idx_source_registry_status ON source_registry(status);
CREATE INDEX IF NOT EXISTS idx_source_versions_source ON source_versions(source_id, version);
CREATE INDEX IF NOT EXISTS idx_source_versions_tenant ON source_versions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_source_gate_results_source ON source_gate_results(source_id, version);
CREATE INDEX IF NOT EXISTS idx_source_audit_log_source ON source_audit_log(source_id);
CREATE INDEX IF NOT EXISTS idx_source_audit_log_tenant ON source_audit_log(tenant_id);

COMMIT;
