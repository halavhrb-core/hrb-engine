-- HRB ENGINE operational workflows for inventory, spare parts, and grocery sectors.
-- PostgreSQL only; additive and idempotent; no seed/demo/customer data.

BEGIN;

CREATE TABLE IF NOT EXISTS purchase_orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  order_number varchar(64) NOT NULL,
  sector varchar(32) NOT NULL CHECK (sector IN ('inventory','spare_parts','grocery')),
  supplier_id integer,
  branch_id integer,
  warehouse_id integer,
  status varchar(24) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','partially_received','received','cancelled')),
  subtotal numeric(16,2) NOT NULL DEFAULT 0,
  tax_total numeric(16,2) NOT NULL DEFAULT 0,
  grand_total numeric(16,2) NOT NULL DEFAULT 0,
  notes text,
  created_by varchar(256) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  received_at timestamptz,
  UNIQUE (tenant_id, order_number)
);
CREATE INDEX IF NOT EXISTS purchase_orders_tenant_status_idx ON purchase_orders (tenant_id, status, created_at);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  purchase_order_id bigint NOT NULL REFERENCES purchase_orders(id) ON DELETE RESTRICT,
  item_id integer NOT NULL,
  description varchar(255) NOT NULL,
  ordered_qty numeric(14,3) NOT NULL CHECK (ordered_qty > 0),
  received_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  unit_cost numeric(14,2) NOT NULL CHECK (unit_cost >= 0),
  vat_rate numeric(5,2) NOT NULL DEFAULT 15 CHECK (vat_rate BETWEEN 0 AND 100),
  line_total numeric(16,2) NOT NULL,
  UNIQUE (tenant_id, purchase_order_id, item_id)
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  sale_number varchar(64) NOT NULL,
  sector varchar(32) NOT NULL CHECK (sector IN ('inventory','spare_parts','grocery')),
  customer_id integer,
  branch_id integer,
  warehouse_id integer,
  channel varchar(24) NOT NULL DEFAULT 'counter' CHECK (channel IN ('counter','pos','online','contract','work_order')),
  status varchar(24) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','confirmed','completed','partially_returned','returned','cancelled')),
  subtotal numeric(16,2) NOT NULL DEFAULT 0,
  discount_total numeric(16,2) NOT NULL DEFAULT 0,
  tax_total numeric(16,2) NOT NULL DEFAULT 0,
  grand_total numeric(16,2) NOT NULL DEFAULT 0,
  payment_method varchar(32),
  external_reference varchar(128),
  created_by varchar(256) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (tenant_id, sale_number)
);
CREATE INDEX IF NOT EXISTS sales_orders_tenant_status_idx ON sales_orders (tenant_id, status, created_at);

CREATE TABLE IF NOT EXISTS sales_order_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  sales_order_id bigint NOT NULL REFERENCES sales_orders(id) ON DELETE RESTRICT,
  item_id integer NOT NULL,
  description varchar(255) NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  returned_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (returned_qty >= 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  vat_rate numeric(5,2) NOT NULL DEFAULT 15 CHECK (vat_rate BETWEEN 0 AND 100),
  line_total numeric(16,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS sales_order_lines_order_idx ON sales_order_lines (tenant_id, sales_order_id);

CREATE TABLE IF NOT EXISTS stock_transfers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  transfer_number varchar(64) NOT NULL,
  sector varchar(32) NOT NULL CHECK (sector IN ('inventory','spare_parts','grocery')),
  source_warehouse_id integer NOT NULL,
  destination_warehouse_id integer NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','in_transit','completed','cancelled')),
  created_by varchar(256) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK (source_warehouse_id <> destination_warehouse_id),
  UNIQUE (tenant_id, transfer_number)
);

CREATE TABLE IF NOT EXISTS stock_transfer_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  transfer_id bigint NOT NULL REFERENCES stock_transfers(id) ON DELETE RESTRICT,
  item_id integer NOT NULL,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS stock_counts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  count_number varchar(64) NOT NULL,
  sector varchar(32) NOT NULL CHECK (sector IN ('inventory','spare_parts','grocery')),
  warehouse_id integer,
  status varchar(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open','counted','posted','cancelled')),
  created_by varchar(256) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  posted_at timestamptz,
  UNIQUE (tenant_id, count_number)
);

CREATE TABLE IF NOT EXISTS stock_count_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  stock_count_id bigint NOT NULL REFERENCES stock_counts(id) ON DELETE RESTRICT,
  item_id integer NOT NULL,
  system_qty numeric(14,3) NOT NULL,
  counted_qty numeric(14,3) NOT NULL CHECK (counted_qty >= 0),
  variance_qty numeric(14,3) NOT NULL,
  posted boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS spare_part_reservations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  part_id integer NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
  work_order_id bigint,
  vehicle_id integer,
  quantity integer NOT NULL CHECK (quantity > 0),
  status varchar(20) NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','issued','released','cancelled')),
  reserved_by varchar(256) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE INDEX IF NOT EXISTS spare_part_reservations_tenant_part_idx ON spare_part_reservations (tenant_id, part_id, status);

CREATE TABLE IF NOT EXISTS workshop_orders (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  work_order_number varchar(64) NOT NULL,
  vehicle_id integer,
  customer_id integer,
  branch_id integer,
  odometer integer,
  complaint text,
  diagnosis text,
  status varchar(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open','diagnosing','waiting_parts','in_progress','completed','cancelled')),
  assigned_to integer,
  created_by varchar(256) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (tenant_id, work_order_number)
);

CREATE TABLE IF NOT EXISTS workshop_order_parts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  work_order_id bigint NOT NULL REFERENCES workshop_orders(id) ON DELETE RESTRICT,
  part_id integer NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL DEFAULT 0,
  reservation_id bigint REFERENCES spare_part_reservations(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS pos_receipts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  receipt_number varchar(64) NOT NULL,
  sales_order_id bigint NOT NULL REFERENCES sales_orders(id) ON DELETE RESTRICT,
  branch_id integer,
  cashier_open_id varchar(256) NOT NULL,
  payment_method varchar(32) NOT NULL,
  amount_received numeric(16,2) NOT NULL CHECK (amount_received >= 0),
  change_due numeric(16,2) NOT NULL DEFAULT 0 CHECK (change_due >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, receipt_number)
);

-- Accounting linkage without forcing use of the unsafe legacy accounting router.
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS journal_entry_id integer;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS journal_entry_id integer;
ALTER TABLE stock_counts ADD COLUMN IF NOT EXISTS journal_entry_id integer;
ALTER TABLE workshop_orders ADD COLUMN IF NOT EXISTS sales_order_id bigint;

COMMIT;
