-- 0040: Tenant sector-template composition and resumable setup progress.
-- Additive only. No customer records, credentials, source payloads, or separate
-- trial database are created. All records are tenant-bound and audit-referenced.

BEGIN;

CREATE TABLE IF NOT EXISTS tenant_sector_template_configs (
  tenant_id varchar(64) PRIMARY KEY,
  template_id varchar(48) NOT NULL,
  composition jsonb NOT NULL DEFAULT '{}'::jsonb,
  proposed_modules jsonb NOT NULL DEFAULT '[]'::jsonb,
  applied_modules jsonb NOT NULL DEFAULT '[]'::jsonb,
  role_template_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  state varchar(32) NOT NULL DEFAULT 'DRAFT',
  applied_at timestamptz,
  applied_by integer,
  archived_at timestamptz,
  archived_by integer,
  created_by integer NOT NULL,
  updated_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_sector_template_state_ck
    CHECK (state IN ('DRAFT', 'PROPOSED', 'APPLIED', 'NEEDS_ATTENTION', 'ARCHIVED')),
  CONSTRAINT tenant_sector_template_id_ck
    CHECK (template_id IN ('SUPERMARKET_GROCERY', 'SPARE_PARTS', 'RESTAURANT_BUFFET', 'WORKSHOP', 'LOGISTICS', 'GENERAL_TRADING', 'SERVICES_OFFICE', 'FACTORY', 'FARM_AGRICULTURE', 'MULTI_BRANCH_COMPANY'))
);

CREATE TABLE IF NOT EXISTS tenant_setup_progress (
  tenant_id varchar(64) NOT NULL,
  step_code varchar(48) NOT NULL,
  state varchar(32) NOT NULL DEFAULT 'NOT_STARTED',
  source_mirror_connection_id uuid,
  intake_batch_id varchar(96),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_ref varchar(255),
  updated_by integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, step_code),
  CONSTRAINT tenant_setup_progress_step_ck
    CHECK (step_code IN ('BUSINESS_IDENTITY', 'ACCOUNTING', 'INVENTORY', 'CUSTOMERS_SUPPLIERS', 'USERS_EMPLOYEES', 'POS_CASHIERS', 'LICENSES_COMPLIANCE', 'VEHICLES_GPS', 'CAMERAS', 'EXTERNAL_INTEGRATIONS')),
  CONSTRAINT tenant_setup_progress_state_ck
    CHECK (state IN ('NOT_STARTED', 'DISCOVERED', 'CONNECTED', 'SNAPSHOT_COMPLETE', 'MAPPED', 'VALIDATED', 'RECONCILED', 'READY', 'NEEDS_ATTENTION'))
);
CREATE INDEX IF NOT EXISTS tenant_setup_progress_tenant_state_idx
  ON tenant_setup_progress (tenant_id, state, updated_at DESC);

COMMIT;
