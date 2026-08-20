-- HRB manufacturing and agriculture intake foundation.
-- Additive only. These entities are tenant-scoped and receive data only through
-- the verified Intake Core workflow: stage → dry-run → human approval → apply.

BEGIN;

-- Ingestion Core originally admitted three sectors only. Extend its two server-side
-- constraints together so batch creation and mapping configuration cannot diverge.
ALTER TABLE intake_batches DROP CONSTRAINT IF EXISTS intake_batches_sector_code_chk;
ALTER TABLE intake_batches ADD CONSTRAINT intake_batches_sector_code_chk
  CHECK (sector_code IN ('SPARE_PARTS','GROCERY','LOGISTICS','MANUFACTURING','AGRICULTURE'));
ALTER TABLE intake_mapping_rules DROP CONSTRAINT IF EXISTS intake_mapping_sector_code_chk;
ALTER TABLE intake_mapping_rules ADD CONSTRAINT intake_mapping_sector_code_chk
  CHECK (sector_code IN ('SPARE_PARTS','GROCERY','LOGISTICS','MANUFACTURING','AGRICULTURE'));

CREATE TABLE IF NOT EXISTS manufacturing_products (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  sku varchar(128) NOT NULL,
  name varchar(256) NOT NULL,
  category varchar(128),
  unit varchar(32) NOT NULL DEFAULT 'piece',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, sku)
);
CREATE INDEX IF NOT EXISTS manufacturing_products_tenant_active_idx
  ON manufacturing_products (tenant_id, is_active, category);

CREATE TABLE IF NOT EXISTS production_batches (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  batch_code varchar(128) NOT NULL,
  product_id integer NOT NULL REFERENCES manufacturing_products(id) ON DELETE RESTRICT,
  planned_quantity numeric(14,3),
  produced_quantity numeric(14,3),
  status varchar(32) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','IN_PROGRESS','COMPLETED','CANCELLED')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, batch_code)
);
CREATE INDEX IF NOT EXISTS production_batches_tenant_status_idx
  ON production_batches (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS farm_fields (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  field_code varchar(128) NOT NULL,
  name varchar(256) NOT NULL,
  region varchar(128),
  area_hectares numeric(12,3),
  irrigation_type varchar(32) CHECK (irrigation_type IS NULL OR irrigation_type IN ('PIVOT','DRIP','FLOOD','OTHER')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, field_code)
);
CREATE INDEX IF NOT EXISTS farm_fields_tenant_active_idx
  ON farm_fields (tenant_id, is_active, region);

CREATE TABLE IF NOT EXISTS crop_cycles (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  cycle_code varchar(128) NOT NULL,
  field_id integer NOT NULL REFERENCES farm_fields(id) ON DELETE RESTRICT,
  crop_type varchar(128) NOT NULL,
  cultivation_mode varchar(32) NOT NULL CHECK (cultivation_mode IN ('CONTINUOUS','SEASONAL')),
  planted_at date,
  expected_harvest_at date,
  status varchar(32) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','GROWING','HARVEST_READY','HARVESTED','CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, cycle_code)
);
CREATE INDEX IF NOT EXISTS crop_cycles_tenant_status_idx
  ON crop_cycles (tenant_id, status, crop_type);

COMMIT;
