BEGIN;

CREATE TABLE IF NOT EXISTS factory_maintenance_assets (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id),
  branch_id integer NOT NULL,
  asset_code varchar(64) NOT NULL,
  name varchar(180) NOT NULL,
  category varchar(100),
  manufacturer varchar(100),
  model varchar(100),
  serial_number varchar(120),
  criticality varchar(16) NOT NULL DEFAULT 'MEDIUM'
    CHECK (criticality IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status varchar(24) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','OUT_OF_SERVICE','RETIRED')),
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, asset_code),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS factory_maintenance_assets_tenant_site_idx
  ON factory_maintenance_assets(tenant_id, branch_id, status)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS factory_maintenance_plans (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id),
  asset_id uuid NOT NULL,
  name varchar(180) NOT NULL,
  frequency_days integer NOT NULL CHECK (frequency_days BETWEEN 1 AND 3650),
  next_due_date date NOT NULL,
  instructions text,
  is_active boolean NOT NULL DEFAULT true,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, asset_id)
    REFERENCES factory_maintenance_assets(tenant_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS factory_maintenance_plans_due_idx
  ON factory_maintenance_plans(tenant_id, next_due_date)
  WHERE is_active=true;

CREATE TABLE IF NOT EXISTS factory_maintenance_work_orders (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id),
  asset_id uuid NOT NULL,
  plan_id uuid,
  title varchar(220) NOT NULL,
  priority varchar(16) NOT NULL DEFAULT 'MEDIUM'
    CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status varchar(24) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED')),
  due_date date,
  notes text,
  started_at timestamptz,
  completed_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, asset_id)
    REFERENCES factory_maintenance_assets(tenant_id, id)
    ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, plan_id)
    REFERENCES factory_maintenance_plans(tenant_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS factory_maintenance_work_orders_tenant_status_idx
  ON factory_maintenance_work_orders(tenant_id, status, due_date);

CREATE UNIQUE INDEX IF NOT EXISTS factory_maintenance_one_open_plan_idx
  ON factory_maintenance_work_orders(tenant_id, plan_id)
  WHERE plan_id IS NOT NULL AND status IN ('OPEN','IN_PROGRESS');

COMMIT;
