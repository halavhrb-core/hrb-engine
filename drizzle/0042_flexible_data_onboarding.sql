-- 0042: Flexible Data Onboarding Engine.
-- Additive metadata/reference tables only. No source file content, tenant commercial
-- data, credentials, or parallel catalog/inventory store is created here.

BEGIN;

CREATE TABLE IF NOT EXISTS global_automotive_parts_master (
  global_part_id uuid PRIMARY KEY,
  normalized_part_number varchar(128) NOT NULL,
  normalized_manufacturer varchar(128),
  normalized_oem_number varchar(128),
  barcode varchar(64),
  display_name varchar(255) NOT NULL,
  brand varchar(128),
  category varchar(128),
  compatibility jsonb NOT NULL DEFAULT '[]'::jsonb,
  alternate_numbers jsonb NOT NULL DEFAULT '[]'::jsonb,
  specification jsonb NOT NULL DEFAULT '{}'::jsonb,
  identity_hash char(64) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS global_auto_parts_primary_uq
  ON global_automotive_parts_master (normalized_part_number, coalesce(normalized_manufacturer, ''), coalesce(normalized_oem_number, ''));
CREATE UNIQUE INDEX IF NOT EXISTS global_auto_parts_barcode_uq
  ON global_automotive_parts_master (barcode) WHERE barcode IS NOT NULL;

CREATE TABLE IF NOT EXISTS global_grocery_products_master (
  global_product_id uuid PRIMARY KEY,
  normalized_gtin varchar(64),
  normalized_name varchar(255) NOT NULL,
  normalized_brand varchar(128),
  normalized_package_size varchar(64),
  unit varchar(32),
  variant varchar(128),
  category varchar(128),
  specification jsonb NOT NULL DEFAULT '{}'::jsonb,
  identity_hash char(64) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT global_grocery_identity_ck CHECK (normalized_gtin IS NOT NULL OR normalized_name <> '')
);
CREATE UNIQUE INDEX IF NOT EXISTS global_grocery_gtin_uq
  ON global_grocery_products_master (normalized_gtin) WHERE normalized_gtin IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS global_grocery_name_uq
  ON global_grocery_products_master (normalized_name, coalesce(normalized_brand, ''), coalesce(normalized_package_size, ''), coalesce(unit, ''), coalesce(variant, ''));

CREATE TABLE IF NOT EXISTS tenant_catalog_bindings (
  binding_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  sector_code varchar(32) NOT NULL CHECK (sector_code IN ('SPARE_PARTS', 'GROCERY', 'GENERIC_INVENTORY')),
  global_part_id uuid REFERENCES global_automotive_parts_master(global_part_id) ON DELETE RESTRICT,
  global_product_id uuid REFERENCES global_grocery_products_master(global_product_id) ON DELETE RESTRICT,
  local_entity_type varchar(32) NOT NULL CHECK (local_entity_type IN ('spare_parts', 'grocery_items', 'inventory_items')),
  local_entity_id bigint NOT NULL,
  source_batch_id varchar(96),
  match_confidence varchar(32) NOT NULL CHECK (match_confidence IN ('EXACT_MATCH', 'HIGH_CONFIDENCE', 'REVIEW_REQUIRED', 'NO_MATCH', 'MANUAL_CREATE')),
  binding_status varchar(32) NOT NULL DEFAULT 'ACTIVE' CHECK (binding_status IN ('ACTIVE', 'ARCHIVED')),
  created_by integer NOT NULL,
  archived_by integer,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_catalog_binding_global_identity_ck CHECK ((global_part_id IS NOT NULL)::int + (global_product_id IS NOT NULL)::int <= 1),
  CONSTRAINT tenant_catalog_binding_actor_fk FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenant_catalog_binding_archive_actor_fk FOREIGN KEY (tenant_id, archived_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS tenant_catalog_bindings_local_active_uq
  ON tenant_catalog_bindings (tenant_id, local_entity_type, local_entity_id) WHERE binding_status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS tenant_catalog_bindings_tenant_sector_idx
  ON tenant_catalog_bindings (tenant_id, sector_code, created_at DESC);

CREATE TABLE IF NOT EXISTS flexible_onboarding_runs (
  run_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  mode varchar(32) NOT NULL CHECK (mode IN ('CREATE_FROM_ZERO', 'GUIDED_STOCK_FILL', 'SMART_MIGRATION_LAYER')),
  sector_code varchar(32) NOT NULL CHECK (sector_code IN ('SPARE_PARTS', 'GROCERY', 'GENERIC_INVENTORY')),
  state varchar(32) NOT NULL DEFAULT 'DRAFT' CHECK (state IN ('DRAFT', 'STAGING', 'REVIEW_REQUIRED', 'READY_TO_APPLY', 'APPLIED', 'ROLLED_BACK', 'FAILED', 'ARCHIVED')),
  intake_batch_id varchar(96) NOT NULL,
  idempotency_key char(64) NOT NULL,
  checkpoint jsonb NOT NULL DEFAULT '{"lastOrdinal":0,"state":"DRAFT"}'::jsonb,
  created_by integer NOT NULL,
  updated_by integer NOT NULL,
  archived_by integer,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT flexible_onboarding_run_tenant_batch_uq UNIQUE (tenant_id, intake_batch_id),
  CONSTRAINT flexible_onboarding_run_tenant_run_uq UNIQUE (tenant_id, run_id),
  CONSTRAINT flexible_onboarding_run_tenant_idempotency_uq UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT flexible_onboarding_run_creator_fk FOREIGN KEY (tenant_id, created_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT flexible_onboarding_run_updater_fk FOREIGN KEY (tenant_id, updated_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT flexible_onboarding_run_archiver_fk FOREIGN KEY (tenant_id, archived_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT flexible_onboarding_run_batch_fk FOREIGN KEY (tenant_id, intake_batch_id) REFERENCES intake_batches(tenant_id, batch_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS flexible_onboarding_runs_tenant_state_idx ON flexible_onboarding_runs (tenant_id, state, updated_at DESC);

CREATE TABLE IF NOT EXISTS one_time_migration_passes (
  pass_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  token_hash char(64) NOT NULL UNIQUE,
  token_hint varchar(16) NOT NULL,
  sector_code varchar(32) NOT NULL CHECK (sector_code IN ('SPARE_PARTS', 'GROCERY', 'GENERIC_INVENTORY')),
  allowed_mode varchar(32) NOT NULL DEFAULT 'SMART_MIGRATION_LAYER' CHECK (allowed_mode = 'SMART_MIGRATION_LAYER'),
  allowed_methods jsonb NOT NULL DEFAULT '["BROWSER_UPLOAD","LOCAL_IMPORTER"]'::jsonb,
  status varchar(32) NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'ACTIVE', 'CONSUMED', 'REVOKED', 'EXPIRED')),
  expires_at timestamptz NOT NULL,
  issued_by integer NOT NULL,
  revoked_by integer,
  revoked_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT migration_pass_tenant_pass_uq UNIQUE (tenant_id, pass_id),
  CONSTRAINT migration_pass_issuer_fk FOREIGN KEY (tenant_id, issued_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT migration_pass_revoker_fk FOREIGN KEY (tenant_id, revoked_by) REFERENCES users(tenant_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS migration_pass_tenant_status_idx ON one_time_migration_passes (tenant_id, status, expires_at);

CREATE TABLE IF NOT EXISTS migration_manifests (
  manifest_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  pass_id uuid NOT NULL,
  run_id uuid NOT NULL,
  manifest_hash char(64) NOT NULL,
  source_label varchar(128) NOT NULL,
  source_type varchar(32) NOT NULL CHECK (source_type IN ('BROWSER_UPLOAD', 'LOCAL_IMPORTER')),
  object_reference varchar(500),
  object_content_type varchar(100),
  object_size_bytes bigint,
  expected_chunks integer NOT NULL CHECK (expected_chunks > 0 AND expected_chunks <= 1000000),
  last_accepted_chunk integer NOT NULL DEFAULT 0 CHECK (last_accepted_chunk >= 0),
  status varchar(32) NOT NULL DEFAULT 'DISCOVERED' CHECK (status IN ('DISCOVERED', 'UPLOADING', 'STAGED', 'REVIEW_REQUIRED', 'APPLIED', 'FAILED', 'REVOKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT migration_manifest_tenant_manifest_uq UNIQUE (tenant_id, manifest_id),
  CONSTRAINT migration_manifest_tenant_pass_uq UNIQUE (tenant_id, pass_id),
  CONSTRAINT migration_manifest_tenant_run_uq UNIQUE (tenant_id, run_id),
  CONSTRAINT migration_manifest_pass_fk FOREIGN KEY (tenant_id, pass_id) REFERENCES one_time_migration_passes(tenant_id, pass_id) ON DELETE RESTRICT,
  CONSTRAINT migration_manifest_run_fk FOREIGN KEY (tenant_id, run_id) REFERENCES flexible_onboarding_runs(tenant_id, run_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS migration_manifests_tenant_status_idx ON migration_manifests (tenant_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS migration_manifest_chunks (
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  manifest_id uuid NOT NULL,
  chunk_ordinal integer NOT NULL CHECK (chunk_ordinal > 0 AND chunk_ordinal <= 1000000),
  chunk_hash char(64) NOT NULL,
  object_reference varchar(500),
  record_count integer NOT NULL DEFAULT 0 CHECK (record_count >= 0 AND record_count <= 1000),
  byte_count integer NOT NULL DEFAULT 0 CHECK (byte_count >= 0 AND byte_count <= 10485760),
  state varchar(32) NOT NULL DEFAULT 'ACCEPTED' CHECK (state IN ('ACCEPTED', 'STAGED', 'QUARANTINED', 'FAILED')),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, manifest_id, chunk_ordinal),
  CONSTRAINT migration_chunk_unique_hash_uq UNIQUE (tenant_id, manifest_id, chunk_ordinal, chunk_hash),
  CONSTRAINT migration_chunk_manifest_fk FOREIGN KEY (tenant_id, manifest_id) REFERENCES migration_manifests(tenant_id, manifest_id) ON DELETE RESTRICT
);

COMMIT;
