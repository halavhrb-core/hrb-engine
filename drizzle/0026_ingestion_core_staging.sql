-- HRB Ingestion Core — additive PostgreSQL-only staging model.
-- CUSTOMER DATA INGESTION: no client adapters, no credentials, no operational seed data.
-- Every mutable object is tenant-scoped. Rollback is batch-scoped through
-- intake_canonical_writes; it never selects or deletes a different batch.

BEGIN;

CREATE TABLE IF NOT EXISTS intake_batches (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id varchar(96) NOT NULL,
  tenant_id varchar(64) NOT NULL,
  source_id varchar(128) NOT NULL,
  source_version integer,
  sector_code varchar(32) NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'DISCOVERED',
  mapping_version integer NOT NULL DEFAULT 1,
  source_checksum char(64),
  checkpoint jsonb NOT NULL DEFAULT '{"lastOrdinal":0,"state":"DISCOVERED"}'::jsonb,
  expected_record_count integer,
  staged_record_count integer NOT NULL DEFAULT 0,
  valid_record_count integer NOT NULL DEFAULT 0,
  quarantined_record_count integer NOT NULL DEFAULT 0,
  written_record_count integer NOT NULL DEFAULT 0,
  dry_run_report jsonb,
  reconciliation_summary jsonb,
  created_by integer NOT NULL,
  accepted_by integer,
  accepted_at bigint,
  rolled_back_by integer,
  rolled_back_at bigint,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT intake_batches_sector_code_chk CHECK (sector_code IN ('SPARE_PARTS','GROCERY','LOGISTICS')),
  CONSTRAINT intake_batches_status_chk CHECK (status IN ('DISCOVERED','STAGED','VALIDATING','DRY_RUN_COMPLETE','IMPORTING','RECONCILING','ACCEPTED','FAILED','ROLLED_BACK')),
  CONSTRAINT intake_batches_expected_count_chk CHECK (expected_record_count IS NULL OR expected_record_count >= 0),
  CONSTRAINT intake_batches_unique_tenant_batch UNIQUE (tenant_id, batch_id)
);
CREATE INDEX IF NOT EXISTS intake_batches_tenant_status_idx ON intake_batches (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS intake_batches_tenant_source_idx ON intake_batches (tenant_id, source_id, created_at DESC);

CREATE TABLE IF NOT EXISTS intake_staging_records (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  batch_id varchar(96) NOT NULL,
  record_ordinal integer NOT NULL,
  external_id varchar(255) NOT NULL,
  entity_type varchar(64) NOT NULL,
  checksum char(64) NOT NULL,
  raw_payload jsonb NOT NULL,
  normalized_payload jsonb,
  provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(32) NOT NULL DEFAULT 'RAW',
  validation_errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  target_entity_type varchar(64),
  target_entity_id bigint,
  processed_at bigint,
  quarantined_at bigint,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT intake_staging_status_chk CHECK (status IN ('RAW','VALID','NEEDS_MAPPING','QUARANTINED','ACCEPTED','WRITTEN','ROLLED_BACK')),
  CONSTRAINT intake_staging_ordinal_chk CHECK (record_ordinal > 0),
  CONSTRAINT intake_staging_tenant_batch_fk FOREIGN KEY (tenant_id, batch_id) REFERENCES intake_batches(tenant_id, batch_id) ON DELETE RESTRICT,
  CONSTRAINT intake_staging_unique_ordinal UNIQUE (tenant_id, batch_id, record_ordinal),
  CONSTRAINT intake_staging_unique_external UNIQUE (tenant_id, batch_id, external_id)
);
CREATE INDEX IF NOT EXISTS intake_staging_tenant_batch_status_idx ON intake_staging_records (tenant_id, batch_id, status, record_ordinal);
CREATE INDEX IF NOT EXISTS intake_staging_tenant_checksum_idx ON intake_staging_records (tenant_id, checksum);

CREATE TABLE IF NOT EXISTS intake_mapping_rules (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  sector_code varchar(32) NOT NULL,
  mapping_version integer NOT NULL DEFAULT 1,
  entity_type varchar(64) NOT NULL,
  source_field varchar(128) NOT NULL,
  target_field varchar(128) NOT NULL,
  transform_code varchar(64),
  default_value jsonb,
  is_required boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by integer NOT NULL,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT intake_mapping_sector_code_chk CHECK (sector_code IN ('SPARE_PARTS','GROCERY','LOGISTICS')),
  CONSTRAINT intake_mapping_unique_rule UNIQUE (tenant_id, sector_code, mapping_version, entity_type, source_field, target_field)
);
CREATE INDEX IF NOT EXISTS intake_mapping_active_idx ON intake_mapping_rules (tenant_id, sector_code, mapping_version, entity_type) WHERE is_active;

CREATE TABLE IF NOT EXISTS intake_reconciliation_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reconciliation_id varchar(96) NOT NULL,
  tenant_id varchar(64) NOT NULL,
  batch_id varchar(96) NOT NULL,
  source_count integer NOT NULL DEFAULT 0,
  valid_count integer NOT NULL DEFAULT 0,
  quarantined_count integer NOT NULL DEFAULT 0,
  target_count integer NOT NULL DEFAULT 0,
  source_totals jsonb NOT NULL DEFAULT '{}'::jsonb,
  target_totals jsonb NOT NULL DEFAULT '{}'::jsonb,
  variance jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(16) NOT NULL,
  created_by integer NOT NULL,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT intake_reconciliation_status_chk CHECK (status IN ('PASS','FAIL','PENDING')),
  CONSTRAINT intake_reconciliation_tenant_batch_fk FOREIGN KEY (tenant_id, batch_id) REFERENCES intake_batches(tenant_id, batch_id) ON DELETE RESTRICT,
  CONSTRAINT intake_reconciliation_unique UNIQUE (tenant_id, reconciliation_id)
);
CREATE INDEX IF NOT EXISTS intake_reconciliation_tenant_batch_idx ON intake_reconciliation_runs (tenant_id, batch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS intake_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  batch_id varchar(96) NOT NULL,
  action varchar(64) NOT NULL,
  actor_id integer NOT NULL,
  correlation_id varchar(96),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT intake_audit_tenant_batch_fk FOREIGN KEY (tenant_id, batch_id) REFERENCES intake_batches(tenant_id, batch_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS intake_audit_tenant_batch_idx ON intake_audit_log (tenant_id, batch_id, created_at DESC);

-- One immutable lineage row for each canonical record created by a batch.
-- This permits safe rollback of only the rows written by that batch.
CREATE TABLE IF NOT EXISTS intake_canonical_writes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  batch_id varchar(96) NOT NULL,
  staging_record_id bigint NOT NULL REFERENCES intake_staging_records(id) ON DELETE RESTRICT,
  target_entity_type varchar(64) NOT NULL,
  target_entity_id bigint NOT NULL,
  external_id varchar(255) NOT NULL,
  checksum char(64) NOT NULL,
  written_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  rolled_back_at bigint,
  rolled_back_by integer,
  CONSTRAINT intake_writes_tenant_batch_fk FOREIGN KEY (tenant_id, batch_id) REFERENCES intake_batches(tenant_id, batch_id) ON DELETE RESTRICT,
  CONSTRAINT intake_writes_unique_staging UNIQUE (staging_record_id)
);
CREATE INDEX IF NOT EXISTS intake_writes_tenant_batch_idx ON intake_canonical_writes (tenant_id, batch_id, written_at DESC);
CREATE INDEX IF NOT EXISTS intake_writes_target_idx ON intake_canonical_writes (tenant_id, target_entity_type, target_entity_id);

COMMIT;
