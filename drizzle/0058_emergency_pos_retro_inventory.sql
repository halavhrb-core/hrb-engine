-- 0058_emergency_pos_retro_inventory.sql
-- Emergency retail continuity + retrospective camera reconciliation.
-- Raw camera media, RTSP/ONVIF endpoints and credentials remain on the customer-controlled edge/NVR.
BEGIN;

ALTER TABLE smart_edge_connections DROP CONSTRAINT IF EXISTS smart_edge_source_kind_chk;
ALTER TABLE smart_edge_connections ADD CONSTRAINT smart_edge_source_kind_chk CHECK (
  source_kind IN (
    'POSTGRESQL_READ_ONLY','EXPORT_FOLDER','CSV_EXPORT','JSON_EXPORT',
    'CAMERA_ONVIF','CAMERA_RTSP','NVR_EXPORT'
  )
);

CREATE TABLE IF NOT EXISTS retail_emergency_sales (
  sale_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  sale_ref varchar(128) NOT NULL,
  receipt_number varchar(64) NOT NULL,
  branch_id integer NOT NULL,
  warehouse_id integer,
  cash_drawer_ref varchar(96) NOT NULL,
  source_kind varchar(32) NOT NULL CHECK (source_kind IN ('MOBILE_CAMERA','BLUETOOTH_SCANNER','MANUAL')),
  payment_method varchar(16) NOT NULL CHECK (payment_method IN ('CASH','MADA','CARD','OTHER')),
  subtotal numeric(20,2) NOT NULL CHECK (subtotal >= 0),
  vat_total numeric(20,2) NOT NULL CHECK (vat_total >= 0),
  total numeric(20,2) NOT NULL CHECK (total >= 0),
  cashier_user_id integer NOT NULL,
  evidence_hash char(64),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  status varchar(20) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED','VOIDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_emergency_sales_ref_uq UNIQUE (tenant_id,sale_ref),
  CONSTRAINT retail_emergency_sales_receipt_uq UNIQUE (tenant_id,receipt_number),
  CONSTRAINT retail_emergency_sales_tenant_id_uq UNIQUE (tenant_id,sale_id),
  CONSTRAINT retail_emergency_sales_evidence_ck CHECK (evidence_hash IS NULL OR evidence_hash ~ '^[a-f0-9]{64}$')
);
CREATE INDEX IF NOT EXISTS retail_emergency_sales_window_idx
  ON retail_emergency_sales(tenant_id,branch_id,occurred_at DESC,status);

CREATE TABLE IF NOT EXISTS retail_emergency_sale_lines (
  line_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  sale_id uuid NOT NULL,
  source_sector varchar(24) NOT NULL CHECK (source_sector IN ('inventory','grocery','spare_parts')),
  item_id integer NOT NULL,
  sku_ref varchar(160) NOT NULL,
  barcode varchar(80),
  item_name varchar(255) NOT NULL,
  quantity numeric(20,6) NOT NULL CHECK (quantity > 0),
  unit_price numeric(20,6) NOT NULL CHECK (unit_price >= 0),
  vat_rate numeric(8,4) NOT NULL CHECK (vat_rate >= 0 AND vat_rate <= 100),
  line_subtotal numeric(20,2) NOT NULL CHECK (line_subtotal >= 0),
  line_vat numeric(20,2) NOT NULL CHECK (line_vat >= 0),
  line_total numeric(20,2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_emergency_sale_lines_sale_fk FOREIGN KEY (tenant_id,sale_id)
    REFERENCES retail_emergency_sales(tenant_id,sale_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_emergency_sale_lines_sku_idx
  ON retail_emergency_sale_lines(tenant_id,sku_ref,sale_id);

CREATE TABLE IF NOT EXISTS retail_retro_recovery_runs (
  recovery_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  from_at timestamptz NOT NULL,
  to_at timestamptz NOT NULL,
  requested_days smallint NOT NULL CHECK (requested_days BETWEEN 1 AND 7),
  state varchar(24) NOT NULL DEFAULT 'COLLECTING' CHECK (state IN ('COLLECTING','READY','RECONCILED','APPLIED','BLOCKED')),
  expected_sales_total numeric(20,2),
  observed_cash_total numeric(20,2),
  observed_card_total numeric(20,2),
  camera_item_count numeric(20,6),
  recovered_item_count numeric(20,6),
  mismatch_count integer NOT NULL DEFAULT 0 CHECK (mismatch_count >= 0),
  evidence_confidence numeric(5,4) CHECK (evidence_confidence BETWEEN 0 AND 1),
  decision varchar(24) CHECK (decision IN ('GREEN_VERIFIED','REVIEW_REQUIRED','RED_ANOMALY')),
  evidence_digest char(64),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  CONSTRAINT retail_retro_recovery_window_ck CHECK (to_at > from_at AND to_at - from_at <= interval '7 days'),
  CONSTRAINT retail_retro_recovery_digest_ck CHECK (evidence_digest IS NULL OR evidence_digest ~ '^[a-f0-9]{64}$'),
  CONSTRAINT retail_retro_recovery_tenant_id_uq UNIQUE (tenant_id,recovery_id),
  CONSTRAINT retail_retro_recovery_session_fk FOREIGN KEY (tenant_id,closure_id)
    REFERENCES retail_closure_sessions(tenant_id,closure_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_retro_recovery_site_fk FOREIGN KEY (tenant_id,closure_id,site_id)
    REFERENCES retail_closure_sites(tenant_id,closure_id,site_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_retro_recovery_window_idx
  ON retail_retro_recovery_runs(tenant_id,closure_id,site_id,from_at,to_at,state);

CREATE TABLE IF NOT EXISTS retail_retro_camera_observations (
  observation_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  recovery_id uuid NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  zone_id uuid,
  camera_role varchar(20) NOT NULL CHECK (camera_role IN ('FRONT','BAGGING','EXIT','CASH_DRAWER')),
  observation_type varchar(24) NOT NULL CHECK (observation_type IN ('ITEM_SEEN','ITEM_BAGGED','ITEM_EXIT','CASH_COUNT','CARD_TOTAL')),
  sku_ref varchar(160),
  quantity numeric(20,6) CHECK (quantity IS NULL OR quantity >= 0),
  amount numeric(20,2) CHECK (amount IS NULL OR amount >= 0),
  confidence numeric(5,4) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  occurred_at timestamptz NOT NULL,
  evidence_hash char(64) NOT NULL,
  source_event_ref_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_retro_observation_shape_ck CHECK (
    (observation_type IN ('ITEM_SEEN','ITEM_BAGGED','ITEM_EXIT') AND sku_ref IS NOT NULL AND quantity IS NOT NULL)
    OR (observation_type IN ('CASH_COUNT','CARD_TOTAL') AND amount IS NOT NULL)
  ),
  CONSTRAINT retail_retro_observation_hash_ck CHECK (evidence_hash ~ '^[a-f0-9]{64}$' AND source_event_ref_hash ~ '^[a-f0-9]{64}$'),
  CONSTRAINT retail_retro_observation_recovery_fk FOREIGN KEY (tenant_id,recovery_id)
    REFERENCES retail_retro_recovery_runs(tenant_id,recovery_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_retro_observation_uq UNIQUE (tenant_id,recovery_id,camera_role,observation_type,evidence_hash)
);
CREATE INDEX IF NOT EXISTS retail_retro_observation_window_idx
  ON retail_retro_camera_observations(tenant_id,recovery_id,occurred_at,sku_ref,camera_role);

CREATE TABLE IF NOT EXISTS retail_camera_edge_bindings (
  binding_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  edge_id uuid NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  camera_role varchar(20) NOT NULL CHECK (camera_role IN ('FRONT','BAGGING','EXIT','CASH_DRAWER')),
  channel_ref_hash char(64) NOT NULL CHECK (channel_ref_hash ~ '^[a-f0-9]{64}$'),
  state varchar(20) NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','ACTIVE','SUSPENDED','REVOKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_camera_edge_binding_edge_fk FOREIGN KEY (tenant_id,edge_id)
    REFERENCES smart_edge_connections(tenant_id,edge_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_camera_edge_binding_site_fk FOREIGN KEY (tenant_id,closure_id,site_id)
    REFERENCES retail_closure_sites(tenant_id,closure_id,site_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_camera_edge_binding_uq UNIQUE (tenant_id,edge_id,closure_id,site_id,camera_role,channel_ref_hash)
);

COMMIT;
