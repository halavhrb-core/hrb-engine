-- 0073_commerce_order_inbox.sql
-- Synthetic, tenant-scoped commerce order staging. A verified Salla identity is
-- not a live webhook proof; orders remain review-only and never post inventory,
-- accounting entries or payments automatically.

CREATE TABLE IF NOT EXISTS retail_commerce_orders (
  order_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  connection_id integer NOT NULL,
  provider varchar(24) NOT NULL CHECK (provider IN ('SALLA')),
  contract_version varchar(32) NOT NULL CHECK (contract_version = 'commerce.order.v1'),
  external_event_id varchar(190) NOT NULL,
  external_order_id varchar(128) NOT NULL,
  occurred_at timestamptz NOT NULL,
  branch_ref varchar(96) NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  gross_total numeric(16,2) NOT NULL CHECK (gross_total >= 0),
  payload_hash char(64) NOT NULL,
  state varchar(24) NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (state IN ('PENDING_REVIEW','ACCEPTED','REJECTED')),
  inventory_state varchar(24) NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (inventory_state IN ('PENDING_REVIEW','APPLIED','REJECTED')),
  accounting_state varchar(24) NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (accounting_state IN ('PENDING_REVIEW','POSTED','REJECTED')),
  payment_state varchar(24) NOT NULL DEFAULT 'NOT_REQUESTED' CHECK (payment_state IN ('NOT_REQUESTED','PENDING_OWNER','REJECTED')),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_commerce_orders_tenant_order_uq UNIQUE (tenant_id, order_id),
  CONSTRAINT retail_commerce_orders_event_uq UNIQUE (tenant_id, connection_id, external_event_id),
  CONSTRAINT retail_commerce_orders_external_order_uq UNIQUE (tenant_id, connection_id, external_order_id)
);

CREATE TABLE IF NOT EXISTS retail_commerce_order_lines (
  line_id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  order_id uuid NOT NULL,
  sku varchar(96) NOT NULL,
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_commerce_order_lines_tenant_line_uq UNIQUE (tenant_id, line_id),
  CONSTRAINT retail_commerce_order_lines_order_fk FOREIGN KEY (tenant_id, order_id)
    REFERENCES retail_commerce_orders(tenant_id, order_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_commerce_order_lines_sku_uq UNIQUE (tenant_id, order_id, sku)
);

CREATE INDEX IF NOT EXISTS retail_commerce_orders_review_idx
  ON retail_commerce_orders(tenant_id, state, occurred_at DESC);

-- No live webhook or payment endpoint is introduced by this migration.
