-- 0046_retail_purchase_workflow.sql
-- Retail purchase workflow: request -> owner decision -> receipt -> three-way match -> payment request.
-- It records only internal references; no bank credentials, source-system writes, image, video, plate or biometric data are accepted.

CREATE TABLE IF NOT EXISTS retail_purchase_requests (
  request_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  request_number varchar(64) NOT NULL,
  branch_id integer NOT NULL,
  warehouse_id integer,
  supplier_id integer,
  requested_by integer NOT NULL,
  requested_amount numeric(14,2) NOT NULL CHECK (requested_amount >= 0),
  currency char(3) NOT NULL DEFAULT 'SAR',
  reason varchar(1000) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'PENDING_OWNER' CHECK (status IN ('PENDING_OWNER','APPROVED','REJECTED','CANCELLED','PARTIALLY_RECEIVED','RECEIVED','MATCH_EXCEPTION')),
  owner_authorization_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancelled_by integer,
  CONSTRAINT retail_purchase_request_tenant_request_uq UNIQUE (tenant_id, request_id),
  CONSTRAINT retail_purchase_request_tenant_number_uq UNIQUE (tenant_id, request_number),
  CONSTRAINT retail_purchase_request_branch_fk FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_purchase_request_warehouse_fk FOREIGN KEY (tenant_id, warehouse_id)
    REFERENCES warehouses(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_purchase_request_authorization_fk FOREIGN KEY (tenant_id, owner_authorization_id)
    REFERENCES retail_owner_authorizations(tenant_id, authorization_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_purchase_request_tenant_status_idx
  ON retail_purchase_requests(tenant_id, branch_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS retail_purchase_request_lines (
  line_id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  request_id uuid NOT NULL,
  item_id integer,
  description varchar(500) NOT NULL,
  requested_quantity numeric(12,3) NOT NULL CHECK (requested_quantity > 0),
  expected_unit_cost numeric(14,2) NOT NULL CHECK (expected_unit_cost >= 0),
  received_quantity numeric(12,3) NOT NULL DEFAULT 0 CHECK (received_quantity >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_purchase_line_tenant_line_uq UNIQUE (tenant_id, line_id),
  CONSTRAINT retail_purchase_line_request_fk FOREIGN KEY (tenant_id, request_id)
    REFERENCES retail_purchase_requests(tenant_id, request_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_purchase_line_item_fk FOREIGN KEY (tenant_id, item_id)
    REFERENCES inventory_items(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_purchase_lines_tenant_request_idx
  ON retail_purchase_request_lines(tenant_id, request_id);

CREATE TABLE IF NOT EXISTS retail_goods_receipts (
  receipt_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  request_id uuid NOT NULL,
  branch_id integer NOT NULL,
  warehouse_id integer,
  receipt_number varchar(64) NOT NULL,
  supplier_invoice_ref varchar(128) NOT NULL,
  received_amount numeric(14,2) NOT NULL CHECK (received_amount >= 0),
  received_by integer NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'PENDING_MATCH' CHECK (status IN ('PENDING_MATCH','MATCHED','MATCH_EXCEPTION','REJECTED')),
  received_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by integer,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_goods_receipt_tenant_receipt_uq UNIQUE (tenant_id, receipt_id),
  CONSTRAINT retail_goods_receipt_tenant_number_uq UNIQUE (tenant_id, receipt_number),
  CONSTRAINT retail_goods_receipt_tenant_invoice_uq UNIQUE (tenant_id, supplier_invoice_ref),
  CONSTRAINT retail_goods_receipt_request_fk FOREIGN KEY (tenant_id, request_id)
    REFERENCES retail_purchase_requests(tenant_id, request_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_goods_receipt_branch_fk FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_goods_receipt_warehouse_fk FOREIGN KEY (tenant_id, warehouse_id)
    REFERENCES warehouses(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_goods_receipts_tenant_status_idx
  ON retail_goods_receipts(tenant_id, branch_id, status, received_at DESC);

CREATE TABLE IF NOT EXISTS retail_goods_receipt_lines (
  line_id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  receipt_id uuid NOT NULL,
  request_line_id bigint NOT NULL,
  received_quantity numeric(12,3) NOT NULL CHECK (received_quantity > 0),
  actual_unit_cost numeric(14,2) NOT NULL CHECK (actual_unit_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_goods_receipt_line_tenant_line_uq UNIQUE (tenant_id, line_id),
  CONSTRAINT retail_goods_receipt_line_receipt_fk FOREIGN KEY (tenant_id, receipt_id)
    REFERENCES retail_goods_receipts(tenant_id, receipt_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_goods_receipt_line_request_line_fk FOREIGN KEY (tenant_id, request_line_id)
    REFERENCES retail_purchase_request_lines(tenant_id, line_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_goods_receipt_line_once_uq UNIQUE (tenant_id, receipt_id, request_line_id)
);

CREATE TABLE IF NOT EXISTS retail_payment_requests (
  payment_request_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  receipt_id uuid NOT NULL,
  supplier_invoice_ref varchar(128) NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  requested_by integer NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'PENDING_OWNER' CHECK (status IN ('PENDING_OWNER','APPROVED_FOR_EXTERNAL_EXECUTION','REJECTED','EXPIRED','REVOKED')),
  owner_authorization_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_payment_request_tenant_payment_uq UNIQUE (tenant_id, payment_request_id),
  CONSTRAINT retail_payment_request_receipt_uq UNIQUE (tenant_id, receipt_id),
  CONSTRAINT retail_payment_request_receipt_fk FOREIGN KEY (tenant_id, receipt_id)
    REFERENCES retail_goods_receipts(tenant_id, receipt_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_payment_request_authorization_fk FOREIGN KEY (tenant_id, owner_authorization_id)
    REFERENCES retail_owner_authorizations(tenant_id, authorization_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_payment_requests_owner_queue_idx
  ON retail_payment_requests(tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS retail_shift_closures (
  closure_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  branch_id integer NOT NULL,
  cash_drawer_ref varchar(96) NOT NULL,
  shift_ref varchar(96) NOT NULL,
  cashier_user_id integer NOT NULL,
  declared_cash numeric(14,2) NOT NULL CHECK (declared_cash >= 0),
  declared_card numeric(14,2) NOT NULL DEFAULT 0 CHECK (declared_card >= 0),
  status varchar(24) NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW','REVIEWED','DISPUTED')),
  reviewer_user_id integer,
  reviewer_note varchar(1000),
  closed_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_shift_closure_tenant_closure_uq UNIQUE (tenant_id, closure_id),
  CONSTRAINT retail_shift_closure_unique_shift_uq UNIQUE (tenant_id, branch_id, cash_drawer_ref, shift_ref),
  CONSTRAINT retail_shift_closure_branch_fk FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_shift_closure_reviewer_not_cashier_ck CHECK (reviewer_user_id IS NULL OR reviewer_user_id <> cashier_user_id)
);
CREATE INDEX IF NOT EXISTS retail_shift_closure_tenant_status_idx
  ON retail_shift_closures(tenant_id, branch_id, status, closed_at DESC);

-- Records are immutable operational evidence.  Cancel, reject, revoke or dispute; do not DELETE.
