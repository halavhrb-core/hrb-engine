-- HRB ENGINE sector operations foundation
-- PostgreSQL only; additive/idempotent; no DROP, DELETE, destructive rewrite, or seed data.
-- Materializes the canonical inventory/spare-parts/grocery models and gives new
-- logistics/accounting writes an enforceable tenant key at the application layer.

BEGIN;

-- ── Tenant keys for the legacy logistics/accounting tables ──────────────────
-- Existing historical rows remain NULL intentionally. New canonical routes only
-- read rows matching a verified tenant_id, so unclassified legacy rows cannot
-- leak into a tenant view.
ALTER TABLE IF EXISTS vehicles ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
ALTER TABLE IF EXISTS customers ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
ALTER TABLE IF EXISTS shipments ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
ALTER TABLE IF EXISTS trips ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
ALTER TABLE IF EXISTS invoices ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
ALTER TABLE IF EXISTS drivers ADD COLUMN IF NOT EXISTS tenant_id varchar(64);
ALTER TABLE IF EXISTS journal_lines ADD COLUMN IF NOT EXISTS tenant_id varchar(64);

CREATE INDEX IF NOT EXISTS vehicles_tenant_idx ON vehicles (tenant_id);
CREATE INDEX IF NOT EXISTS employees_tenant_idx ON employees (tenant_id);
CREATE INDEX IF NOT EXISTS customers_tenant_idx ON customers (tenant_id);
CREATE INDEX IF NOT EXISTS shipments_tenant_status_idx ON shipments (tenant_id, status);
CREATE INDEX IF NOT EXISTS trips_tenant_status_idx ON trips (tenant_id, status);
CREATE INDEX IF NOT EXISTS invoices_tenant_status_idx ON invoices (tenant_id, status);
CREATE INDEX IF NOT EXISTS drivers_tenant_idx ON drivers (tenant_id);
CREATE INDEX IF NOT EXISTS journal_lines_tenant_entry_idx ON journal_lines (tenant_id, entry_id);

-- Uniqueness must be tenant-scoped for new records. Keep legacy global indexes
-- intact for compatibility and add tenant-aware indexes for canonical callers.
CREATE UNIQUE INDEX IF NOT EXISTS vehicles_tenant_plate_uq
  ON vehicles (tenant_id, platenumber) WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS shipments_tenant_tracking_uq
  ON shipments (tenant_id, trackingnumber) WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_tenant_number_uq
  ON invoices (tenant_id, invoicenumber) WHERE tenant_id IS NOT NULL;

-- ── Branches and suppliers shared by inventory sectors ──────────────────────
CREATE TABLE IF NOT EXISTS branches (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  tenant_id varchar(64) NOT NULL,
  code varchar(32),
  name varchar(255) NOT NULL,
  address text,
  phone varchar(20),
  manager_id integer,
  is_active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
ALTER TABLE branches ADD COLUMN IF NOT EXISTS code varchar(32);
CREATE INDEX IF NOT EXISTS branches_tenant_idx ON branches (tenant_id, is_active);
CREATE UNIQUE INDEX IF NOT EXISTS branches_tenant_code_uq
  ON branches (tenant_id, code) WHERE code IS NOT NULL;

CREATE TABLE IF NOT EXISTS suppliers (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  tenant_id varchar(64) NOT NULL,
  name varchar(255) NOT NULL,
  phone varchar(20),
  email varchar(255),
  address text,
  tax_number varchar(30),
  commercial_reg varchar(30),
  payment_terms varchar(50),
  is_active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE INDEX IF NOT EXISTS suppliers_tenant_idx ON suppliers (tenant_id, is_active);

-- ── Upgrade the shared warehouse/inventory foundation without replacing data ─
ALTER TABLE IF EXISTS warehouses ADD COLUMN IF NOT EXISTS code varchar(64);
ALTER TABLE IF EXISTS warehouses ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE IF EXISTS warehouses ADD COLUMN IF NOT EXISTS capacity numeric(14,3);
ALTER TABLE IF EXISTS warehouses ADD COLUMN IF NOT EXISTS branch_id integer;
CREATE INDEX IF NOT EXISTS warehouses_tenant_active_idx ON warehouses (tenant_id, is_active);
CREATE UNIQUE INDEX IF NOT EXISTS warehouses_tenant_code_uq
  ON warehouses (tenant_id, code) WHERE code IS NOT NULL;

ALTER TABLE IF EXISTS inventory_items ADD COLUMN IF NOT EXISTS branch_id integer;
ALTER TABLE IF EXISTS inventory_items ADD COLUMN IF NOT EXISTS barcode varchar(64);
ALTER TABLE IF EXISTS inventory_items ADD COLUMN IF NOT EXISTS sell_price numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE IF EXISTS inventory_items ADD COLUMN IF NOT EXISTS vat_rate numeric(5,2) NOT NULL DEFAULT 15;
ALTER TABLE IF EXISTS inventory_items ADD COLUMN IF NOT EXISTS reorder_point numeric(12,3) NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS inventory_items_tenant_warehouse_idx
  ON inventory_items (tenant_id, warehouse_id, is_active);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_items_tenant_sku_uq
  ON inventory_items (tenant_id, sku) WHERE sku IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS inventory_items_tenant_barcode_uq
  ON inventory_items (tenant_id, barcode) WHERE barcode IS NOT NULL;

ALTER TABLE IF EXISTS inventory_movements ADD COLUMN IF NOT EXISTS warehouse_id integer;
ALTER TABLE IF EXISTS inventory_movements ADD COLUMN IF NOT EXISTS quantity_before numeric(12,3);
ALTER TABLE IF EXISTS inventory_movements ADD COLUMN IF NOT EXISTS quantity_after numeric(12,3);
ALTER TABLE IF EXISTS inventory_movements ADD COLUMN IF NOT EXISTS unit_cost numeric(14,2);
ALTER TABLE IF EXISTS inventory_movements ADD COLUMN IF NOT EXISTS unit_price numeric(14,2);
ALTER TABLE IF EXISTS inventory_movements ADD COLUMN IF NOT EXISTS journal_entry_id integer;
ALTER TABLE IF EXISTS inventory_movements ADD COLUMN IF NOT EXISTS source_sector varchar(32);
CREATE INDEX IF NOT EXISTS inventory_movements_tenant_item_created_idx
  ON inventory_movements (tenant_id, item_id, created_at);

-- ── Spare parts: full tenant-scoped operational catalogue ────────────────────
CREATE TABLE IF NOT EXISTS spare_parts (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  tenant_id varchar(64) NOT NULL,
  sku varchar(50) NOT NULL,
  barcode varchar(50),
  original_part_number varchar(100),
  alternate_part_number varchar(100),
  name varchar(255) NOT NULL,
  name_en varchar(255),
  brand varchar(100),
  category varchar(100),
  compatible_make varchar(100),
  compatible_model varchar(100),
  compatible_year_from integer,
  compatible_year_to integer,
  compatible_engine varchar(100),
  cost_price numeric(12,2) NOT NULL DEFAULT 0,
  sell_price numeric(12,2) NOT NULL DEFAULT 0,
  vat_rate numeric(5,2) NOT NULL DEFAULT 15,
  warehouse_id integer,
  branch_id integer,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  min_quantity integer NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
  reorder_point integer NOT NULL DEFAULT 0 CHECK (reorder_point >= 0),
  serial_number varchar(100),
  batch_number varchar(100),
  warranty_months integer NOT NULL DEFAULT 0 CHECK (warranty_months >= 0),
  supplier_id integer,
  is_active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE UNIQUE INDEX IF NOT EXISTS spare_parts_tenant_sku_uq ON spare_parts (tenant_id, sku);
CREATE UNIQUE INDEX IF NOT EXISTS spare_parts_tenant_barcode_uq
  ON spare_parts (tenant_id, barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS spare_parts_tenant_stock_idx
  ON spare_parts (tenant_id, is_active, quantity, reorder_point);
CREATE INDEX IF NOT EXISTS spare_parts_compatibility_idx
  ON spare_parts (tenant_id, compatible_make, compatible_model);

CREATE TABLE IF NOT EXISTS spare_part_movements (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  tenant_id varchar(64) NOT NULL,
  part_id integer NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
  movement_type varchar(30) NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  quantity_before integer NOT NULL CHECK (quantity_before >= 0),
  quantity_after integer NOT NULL CHECK (quantity_after >= 0),
  unit_cost numeric(12,2),
  unit_price numeric(12,2),
  reference_number varchar(50),
  journal_entry_id integer,
  notes text,
  created_by integer,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE INDEX IF NOT EXISTS spare_part_movements_tenant_part_idx
  ON spare_part_movements (tenant_id, part_id, created_at);

-- ── Grocery/supermarket: batches, expiry, pricing and movements ─────────────
CREATE TABLE IF NOT EXISTS grocery_items (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  tenant_id varchar(64) NOT NULL,
  barcode varchar(50) NOT NULL,
  plu varchar(20),
  name varchar(255) NOT NULL,
  name_en varchar(255),
  category varchar(100),
  unit varchar(20) NOT NULL DEFAULT 'piece',
  weight numeric(10,3),
  cost_price numeric(12,2) NOT NULL DEFAULT 0,
  sell_price numeric(12,2) NOT NULL DEFAULT 0,
  vat_rate numeric(5,2) NOT NULL DEFAULT 15,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  min_quantity integer NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
  reorder_point integer NOT NULL DEFAULT 0 CHECK (reorder_point >= 0),
  batch_number varchar(100),
  expiry_date date,
  expiry_alert_days integer NOT NULL DEFAULT 30 CHECK (expiry_alert_days >= 0),
  warehouse_id integer,
  branch_id integer,
  supplier_id integer,
  is_active boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE UNIQUE INDEX IF NOT EXISTS grocery_items_tenant_barcode_uq ON grocery_items (tenant_id, barcode);
CREATE INDEX IF NOT EXISTS grocery_items_tenant_stock_idx
  ON grocery_items (tenant_id, is_active, quantity, reorder_point);
CREATE INDEX IF NOT EXISTS grocery_items_tenant_expiry_idx
  ON grocery_items (tenant_id, expiry_date) WHERE expiry_date IS NOT NULL;

CREATE TABLE IF NOT EXISTS grocery_movements (
  id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  tenant_id varchar(64) NOT NULL,
  item_id integer NOT NULL REFERENCES grocery_items(id) ON DELETE RESTRICT,
  movement_type varchar(30) NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  quantity_before integer NOT NULL CHECK (quantity_before >= 0),
  quantity_after integer NOT NULL CHECK (quantity_after >= 0),
  unit_cost numeric(12,2),
  unit_price numeric(12,2),
  discount numeric(12,2) NOT NULL DEFAULT 0,
  reference_number varchar(50),
  journal_entry_id integer,
  notes text,
  created_by integer,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE INDEX IF NOT EXISTS grocery_movements_tenant_item_idx
  ON grocery_movements (tenant_id, item_id, created_at);

-- Helpful read indexes for tenant-filtered accounting.
CREATE INDEX IF NOT EXISTS accounts_tenant_active_idx ON accounts (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS journal_entries_tenant_status_date_idx
  ON journal_entries (tenant_id, status, date);

COMMIT;
