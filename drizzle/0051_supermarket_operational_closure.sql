-- 0051_supermarket_operational_closure.sql
-- Additive, tenant-confined evidence and task ledger for supermarket closure.
-- PostgreSQL only. No external connector call, no media payload, no hard delete.

BEGIN;

-- Global primary keys already make (tenant_id,id) unique logically. These
-- composite targets let closure rows enforce tenant-qualified references too.
CREATE UNIQUE INDEX IF NOT EXISTS warehouses_tenant_id_id_uq ON warehouses(tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS vehicles_tenant_id_id_uq ON vehicles(tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS retail_connector_contracts_tenant_contract_id_uq
  ON retail_connector_contracts(tenant_id, contract_id);

CREATE TABLE IF NOT EXISTS retail_closure_sessions (
  closure_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  business_label varchar(160) NOT NULL,
  bootstrap_token_hash char(64) NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
    'DRAFT','READY_FOR_SOURCE_DISCOVERY','IN_PROGRESS','REVIEW_REQUIRED','CLOSED_VERIFIED','BLOCKED'
  )),
  required_source_classes jsonb NOT NULL DEFAULT '["PHYSICAL","INVENTORY"]'::jsonb,
  required_connector_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_cutoff_at timestamptz,
  bootstrap_expires_at timestamptz NOT NULL,
  bootstrap_consumed_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_closure_tenant_closure_uq UNIQUE (tenant_id, closure_id),
  CONSTRAINT retail_closure_bootstrap_hash_uq UNIQUE (bootstrap_token_hash),
  CONSTRAINT retail_closure_bootstrap_expiry_ck CHECK (bootstrap_expires_at > created_at),
  CONSTRAINT retail_closure_required_sources_array_ck CHECK (jsonb_typeof(required_source_classes) = 'array'),
  CONSTRAINT retail_closure_required_connectors_array_ck CHECK (jsonb_typeof(required_connector_keys) = 'array')
);
CREATE INDEX IF NOT EXISTS retail_closure_sessions_tenant_status_idx
  ON retail_closure_sessions(tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS retail_closure_sites (
  site_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_ref varchar(96) NOT NULL,
  site_type varchar(24) NOT NULL CHECK (site_type IN ('STORE','WAREHOUSE','VEHICLE')),
  display_name varchar(160) NOT NULL,
  branch_id integer,
  warehouse_id integer,
  vehicle_id integer,
  canonical_link_status varchar(16) NOT NULL DEFAULT 'PLANNED' CHECK (canonical_link_status IN ('PLANNED','VERIFIED')),
  source_reference_hash char(64),
  status varchar(24) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','IN_PROGRESS','REVIEW_REQUIRED','VERIFIED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_closure_sites_tenant_site_uq UNIQUE (tenant_id, closure_id, site_ref),
  CONSTRAINT retail_closure_sites_tenant_site_id_uq UNIQUE (tenant_id, closure_id, site_id),
  CONSTRAINT retail_closure_sites_session_fk FOREIGN KEY (tenant_id, closure_id)
    REFERENCES retail_closure_sessions(tenant_id, closure_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_sites_branch_fk FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_sites_warehouse_fk FOREIGN KEY (tenant_id, warehouse_id)
    REFERENCES warehouses(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_sites_vehicle_fk FOREIGN KEY (tenant_id, vehicle_id)
    REFERENCES vehicles(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_sites_canonical_kind_ck CHECK (
    (branch_id IS NULL OR site_type='STORE') AND
    (warehouse_id IS NULL OR site_type='WAREHOUSE') AND
    (vehicle_id IS NULL OR site_type='VEHICLE') AND
    ((branch_id IS NOT NULL)::int + (warehouse_id IS NOT NULL)::int + (vehicle_id IS NOT NULL)::int <= 1)
  )
);

CREATE TABLE IF NOT EXISTS retail_closure_zones (
  zone_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  zone_ref varchar(128) NOT NULL,
  zone_type varchar(32) NOT NULL CHECK (zone_type IN (
    'RECEIVING','COLD_ROOM','FREEZER','BEVERAGES','AISLE','BAY','SHELF','WAREHOUSE_BIN','CASHIER','BACKROOM','VEHICLE_CARGO','OTHER'
  )),
  default_team_key varchar(40) NOT NULL CHECK (default_team_key IN (
    'RECEIVING','COLD_CHAIN','BEVERAGES','SHELF_GROCERY','WAREHOUSE','CASHIER_POS',
    'ACCOUNTING_RECONCILIATION','VEHICLE_DELIVERY','EVIDENCE_REVIEW'
  )),
  aisle_ref varchar(64),
  bay_ref varchar(64),
  shelf_ref varchar(64),
  position_ref varchar(64),
  status varchar(24) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','IN_PROGRESS','REVIEW_REQUIRED','VERIFIED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_closure_zones_tenant_zone_uq UNIQUE (tenant_id, closure_id, site_id, zone_ref),
  CONSTRAINT retail_closure_zones_tenant_zone_id_uq UNIQUE (tenant_id, closure_id, site_id, zone_id),
  CONSTRAINT retail_closure_zones_site_fk FOREIGN KEY (tenant_id, closure_id, site_id)
    REFERENCES retail_closure_sites(tenant_id, closure_id, site_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS retail_closure_tasks (
  task_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  zone_id uuid,
  task_key char(64) NOT NULL,
  team_key varchar(40) NOT NULL CHECK (team_key IN (
    'RECEIVING','COLD_CHAIN','BEVERAGES','SHELF_GROCERY','WAREHOUSE','CASHIER_POS',
    'ACCOUNTING_RECONCILIATION','VEHICLE_DELIVERY','EVIDENCE_REVIEW'
  )),
  task_type varchar(40) NOT NULL CHECK (task_type IN (
    'COUNT','VERIFY_SOURCE','VERIFY_HIDDEN_STOCK','RECONCILE','REVIEW_EXCEPTION','CONFIRM_TRANSFER','CONFIRM_RECEIPT'
  )),
  assigned_user_open_id varchar(256),
  evidence_required boolean NOT NULL DEFAULT false,
  status varchar(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_PROGRESS','REVIEW_REQUIRED','VERIFIED','BLOCKED')),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_closure_tasks_tenant_task_uq UNIQUE (tenant_id, closure_id, task_key),
  CONSTRAINT retail_closure_tasks_site_fk FOREIGN KEY (tenant_id, closure_id, site_id)
    REFERENCES retail_closure_sites(tenant_id, closure_id, site_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_tasks_zone_fk FOREIGN KEY (tenant_id, closure_id, site_id, zone_id)
    REFERENCES retail_closure_zones(tenant_id, closure_id, site_id, zone_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_closure_tasks_queue_idx
  ON retail_closure_tasks(tenant_id, closure_id, team_key, status, created_at);

CREATE TABLE IF NOT EXISTS retail_closure_observations (
  observation_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  zone_id uuid,
  observation_key char(64) NOT NULL,
  source_class varchar(32) NOT NULL CHECK (source_class IN (
    'PHYSICAL','INVENTORY','POS','ACCOUNTING','RECEIPT','TRANSFER','CAMERA_EVENT','SIGNED_EXPORT','AGENT'
  )),
  truth_status varchar(24) NOT NULL CHECK (truth_status IN ('OBSERVED','DERIVED','REVIEW_REQUIRED')),
  sku_ref varchar(160) NOT NULL,
  quantity numeric(20,6),
  source_display_value varchar(96),
  source_reference_hash char(64),
  source_observed_at timestamptz,
  evidence_hash char(64),
  note varchar(1000),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_closure_observations_dedupe_uq UNIQUE (tenant_id, closure_id, observation_key),
  CONSTRAINT retail_closure_observations_site_fk FOREIGN KEY (tenant_id, closure_id, site_id)
    REFERENCES retail_closure_sites(tenant_id, closure_id, site_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_observations_zone_fk FOREIGN KEY (tenant_id, closure_id, site_id, zone_id)
    REFERENCES retail_closure_zones(tenant_id, closure_id, site_id, zone_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_closure_observations_reconcile_idx
  ON retail_closure_observations(tenant_id, closure_id, site_id, zone_id, sku_ref, source_class);

CREATE TABLE IF NOT EXISTS retail_closure_discrepancies (
  discrepancy_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  zone_id uuid,
  discrepancy_key char(64) NOT NULL,
  sku_ref varchar(160) NOT NULL,
  code varchar(48) NOT NULL CHECK (code IN (
    'COUNT_MISMATCH','ACCOUNTING_NEGATIVE_ZERO','NEGATIVE_STOCK','POS_WITHOUT_STOCK_MOVEMENT',
    'STOCK_WITHOUT_POS','RECEIPT_NOT_POSTED','TRANSFER_GAP','CAMERA_EVIDENCE_CONFLICT',
    'SOURCE_STALE','MISSING_EVIDENCE','DUPLICATE_OBSERVATION'
  )),
  severity varchar(16) NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status varchar(32) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','REVIEW_REQUIRED','RESOLVED','DISMISSED_WITH_EVIDENCE')),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT retail_closure_discrepancies_uq UNIQUE (tenant_id, closure_id, discrepancy_key),
  CONSTRAINT retail_closure_discrepancies_site_fk FOREIGN KEY (tenant_id, closure_id, site_id)
    REFERENCES retail_closure_sites(tenant_id, closure_id, site_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_discrepancies_zone_fk FOREIGN KEY (tenant_id, closure_id, site_id, zone_id)
    REFERENCES retail_closure_zones(tenant_id, closure_id, site_id, zone_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_closure_discrepancies_queue_idx
  ON retail_closure_discrepancies(tenant_id, closure_id, severity, status, created_at);

CREATE TABLE IF NOT EXISTS retail_closure_connector_receipts (
  receipt_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  contract_id uuid NOT NULL,
  provider_key varchar(48) NOT NULL,
  health_status varchar(16) NOT NULL CHECK (health_status IN ('READ_OK','DEGRADED','FAILED')),
  capability_scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_hash char(64) NOT NULL,
  observed_at timestamptz NOT NULL,
  recorded_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_closure_connector_receipts_uq UNIQUE (tenant_id, closure_id, contract_id, evidence_hash),
  CONSTRAINT retail_closure_connector_receipts_scope_array_ck CHECK (jsonb_typeof(capability_scopes)='array'),
  CONSTRAINT retail_closure_connector_receipts_session_fk FOREIGN KEY (tenant_id, closure_id)
    REFERENCES retail_closure_sessions(tenant_id, closure_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_connector_receipts_contract_fk FOREIGN KEY (tenant_id, contract_id)
    REFERENCES retail_connector_contracts(tenant_id, contract_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_closure_connector_receipts_latest_idx
  ON retail_closure_connector_receipts(tenant_id, closure_id, provider_key, observed_at DESC);

COMMIT;