-- 0045_retail_operational_controls.sql
-- Tenant-confined retail operating controls.  This migration never creates a
-- payment, changes a source system, or stores camera media / biometric data.

-- The old branches table has tenant_id but did not expose a composite unique
-- target.  Add it before later tenant-qualified branch foreign keys.
CREATE UNIQUE INDEX IF NOT EXISTS branches_tenant_id_id_uq ON branches(tenant_id, id);

CREATE TABLE IF NOT EXISTS retail_user_access_scopes (
  scope_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  user_open_id varchar(256) NOT NULL,
  role_key varchar(48) NOT NULL CHECK (role_key IN (
    'OWNER','BRANCH_OPERATOR','CASHIER_BUYER','SHIFT_REVIEWER',
    'CENTRAL_ACCOUNTANT','DATA_REVIEWER','STOCK_AUDITOR'
  )),
  branch_id integer,
  warehouse_id integer,
  cash_drawer_ref varchar(96),
  permitted_actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  request_limit numeric(14,2),
  active_from timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  status varchar(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED','EXPIRED')),
  granted_by integer NOT NULL,
  revoked_by integer,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_scope_tenant_scope_uq UNIQUE (tenant_id, scope_id),
  CONSTRAINT retail_scope_active_range_ck CHECK (expires_at IS NULL OR expires_at > active_from),
  CONSTRAINT retail_scope_limit_nonnegative_ck CHECK (request_limit IS NULL OR request_limit >= 0),
  CONSTRAINT retail_scope_branch_fk FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_scope_warehouse_fk FOREIGN KEY (tenant_id, warehouse_id)
    REFERENCES warehouses(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_user_access_scopes_tenant_user_idx
  ON retail_user_access_scopes(tenant_id, user_open_id, status, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS retail_user_access_scopes_active_role_scope_uq
  ON retail_user_access_scopes(tenant_id, user_open_id, role_key, COALESCE(branch_id, -1), COALESCE(warehouse_id, -1), COALESCE(cash_drawer_ref, ''))
  WHERE status = 'ACTIVE';

-- Owner-created permission receipts are time-bound.  The subject reference is
-- intentionally generic, so a receipt may cover a purchase request, a bank
-- change, or a connector profile without exposing an unrelated record.
CREATE TABLE IF NOT EXISTS retail_owner_authorizations (
  authorization_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  authorization_type varchar(40) NOT NULL CHECK (authorization_type IN (
    'PURCHASE_REQUEST','PAYMENT_RELEASE','SUPPLIER_BANK_CHANGE','CONNECTOR_PROFILE'
  )),
  subject_ref varchar(128) NOT NULL,
  requested_by integer NOT NULL,
  state varchar(16) NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','APPROVED','REJECTED','REVOKED','EXPIRED')),
  requested_amount numeric(14,2),
  amount_limit numeric(14,2),
  requested_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason varchar(1000) NOT NULL,
  approver_id integer,
  decision_note varchar(1000),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_owner_authorizations_tenant_authorization_uq UNIQUE (tenant_id, authorization_id),
  CONSTRAINT retail_owner_authorizations_amount_nonnegative_ck CHECK (
    (requested_amount IS NULL OR requested_amount >= 0)
    AND (amount_limit IS NULL OR amount_limit >= 0)
  ),
  CONSTRAINT retail_owner_authorizations_active_range_ck CHECK (expires_at > requested_at),
  CONSTRAINT retail_owner_authorizations_subject_once_uq UNIQUE (tenant_id, authorization_type, subject_ref)
);
CREATE INDEX IF NOT EXISTS retail_owner_authorizations_owner_queue_idx
  ON retail_owner_authorizations(tenant_id, state, expires_at, requested_at DESC);

-- No hard delete: all scope and authorization retirement is an explicit state.
