-- HRB Smart Edge / Intelligent Acquisition Layer
-- Additive only. Customer-system credentials, database URLs and export paths are
-- intentionally excluded: they remain on the customer-controlled local device.

BEGIN;

CREATE TABLE IF NOT EXISTS smart_edge_connections (
  edge_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  edge_label varchar(128) NOT NULL,
  sector_code varchar(32) NOT NULL,
  source_kind varchar(32) NOT NULL,
  source_fingerprint char(64) NOT NULL,
  device_public_key text NOT NULL,
  requested_branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  consent_reference varchar(256) NOT NULL,
  connection_state varchar(32) NOT NULL DEFAULT 'PENDING_APPROVAL',
  credential_hash char(64) NOT NULL,
  credential_hint char(4) NOT NULL,
  registered_by integer NOT NULL,
  approved_by integer,
  approved_at bigint,
  suspended_at bigint,
  revoked_at bigint,
  last_seen_at bigint,
  latest_sequence bigint NOT NULL DEFAULT 0,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT smart_edge_sector_chk CHECK (sector_code IN ('SPARE_PARTS','GROCERY','LOGISTICS','MANUFACTURING','AGRICULTURE')),
  CONSTRAINT smart_edge_source_kind_chk CHECK (source_kind IN ('POSTGRESQL_READ_ONLY','EXPORT_FOLDER','CSV_EXPORT','JSON_EXPORT')),
  CONSTRAINT smart_edge_connection_state_chk CHECK (connection_state IN ('PENDING_APPROVAL','APPROVED','SUSPENDED','REVOKED')),
  CONSTRAINT smart_edge_source_fingerprint_chk CHECK (source_fingerprint ~ '^[a-f0-9]{64}$'),
  CONSTRAINT smart_edge_credential_hash_chk CHECK (credential_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT smart_edge_unique_tenant_label UNIQUE (tenant_id, edge_label),
  CONSTRAINT smart_edge_unique_tenant_edge UNIQUE (tenant_id, edge_id)
);
CREATE INDEX IF NOT EXISTS smart_edge_connections_tenant_state_idx
  ON smart_edge_connections (tenant_id, connection_state, created_at DESC);

CREATE TABLE IF NOT EXISTS smart_edge_batches (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  edge_id uuid NOT NULL,
  intake_batch_id varchar(96),
  edge_sequence bigint NOT NULL,
  batch_fingerprint char(64) NOT NULL,
  source_checkpoint jsonb NOT NULL,
  record_count integer NOT NULL,
  acceptance_state varchar(32) NOT NULL DEFAULT 'RECEIVED',
  received_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  staged_at bigint,
  quarantined_at bigint,
  CONSTRAINT smart_edge_batches_count_chk CHECK (record_count > 0 AND record_count <= 1000),
  CONSTRAINT smart_edge_batches_state_chk CHECK (acceptance_state IN ('RECEIVED','STAGED','QUARANTINED','REJECTED')),
  CONSTRAINT smart_edge_batches_fingerprint_chk CHECK (batch_fingerprint ~ '^[a-f0-9]{64}$'),
  CONSTRAINT smart_edge_batches_edge_fk FOREIGN KEY (tenant_id, edge_id)
    REFERENCES smart_edge_connections (tenant_id, edge_id) ON DELETE RESTRICT,
  CONSTRAINT smart_edge_batches_unique_sequence UNIQUE (tenant_id, edge_id, edge_sequence),
  CONSTRAINT smart_edge_batches_unique_fingerprint UNIQUE (tenant_id, edge_id, batch_fingerprint),
  CONSTRAINT smart_edge_batches_unique_intake UNIQUE (tenant_id, intake_batch_id)
);
CREATE INDEX IF NOT EXISTS smart_edge_batches_tenant_edge_received_idx
  ON smart_edge_batches (tenant_id, edge_id, received_at DESC);

CREATE TABLE IF NOT EXISTS smart_edge_quarantine (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  edge_id uuid NOT NULL,
  edge_sequence bigint,
  reason_code varchar(96) NOT NULL,
  payload_fingerprint char(64) NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT smart_edge_quarantine_edge_fk FOREIGN KEY (tenant_id, edge_id)
    REFERENCES smart_edge_connections (tenant_id, edge_id) ON DELETE RESTRICT,
  CONSTRAINT smart_edge_quarantine_fingerprint_chk CHECK (payload_fingerprint ~ '^[a-f0-9]{64}$')
);
CREATE INDEX IF NOT EXISTS smart_edge_quarantine_tenant_edge_idx
  ON smart_edge_quarantine (tenant_id, edge_id, created_at DESC);

CREATE TABLE IF NOT EXISTS smart_edge_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  edge_id uuid NOT NULL,
  actor_type varchar(32) NOT NULL,
  actor_reference varchar(128) NOT NULL,
  action varchar(96) NOT NULL,
  correlation_id uuid NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT smart_edge_audit_actor_chk CHECK (actor_type IN ('OWNER','EDGE','SYSTEM')),
  CONSTRAINT smart_edge_audit_edge_fk FOREIGN KEY (tenant_id, edge_id)
    REFERENCES smart_edge_connections (tenant_id, edge_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS smart_edge_audit_tenant_edge_idx
  ON smart_edge_audit_log (tenant_id, edge_id, created_at DESC);

COMMIT;
