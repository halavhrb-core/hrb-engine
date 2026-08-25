-- 0039: Zero-friction onboarding, tenant role templates, business passports,
-- source mirrors, and compliance credentials.
--
-- This is an additive PostgreSQL migration. It does not create a trial database,
-- move any customer data, or enable source write-back. Every record is tenant-bound
-- and append-audited; no hard-delete path is introduced.

BEGIN;

CREATE TABLE IF NOT EXISTS business_activation_journeys (
  tenant_id varchar(64) PRIMARY KEY,
  entry_level varchar(32) NOT NULL DEFAULT 'EXPLORATION',
  activation_status varchar(32) NOT NULL DEFAULT 'EXPLORING',
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  business_verified_at timestamptz,
  created_by integer NOT NULL,
  updated_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_activation_entry_level_ck
    CHECK (entry_level IN ('QUICK_LOGIN', 'EXPLORATION', 'REAL_BUSINESS_ACTIVATION')),
  CONSTRAINT business_activation_status_ck
    CHECK (activation_status IN ('EXPLORING', 'ACTIVATION_STARTED', 'PREFILL_PENDING_CONFIRMATION', 'BUSINESS_VERIFIED', 'TRIAL_ACTIVE', 'SUSPENDED')),
  CONSTRAINT business_activation_trial_window_ck
    CHECK (trial_ends_at IS NULL OR trial_started_at IS NULL OR trial_ends_at > trial_started_at)
);

CREATE TABLE IF NOT EXISTS business_prefill_requests (
  request_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  identifier_type varchar(32) NOT NULL,
  identifier_hash char(64) NOT NULL,
  source_method varchar(32) NOT NULL,
  status varchar(40) NOT NULL DEFAULT 'PREFILL_PENDING_CONFIRMATION',
  source_reference varchar(255),
  result_reference varchar(255),
  requested_by integer NOT NULL,
  confirmed_by integer,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_prefill_identifier_type_ck
    CHECK (identifier_type IN ('QR', 'BARCODE', 'COMMERCIAL_REGISTRATION', 'DOCUMENT', 'OFFICIAL_CONNECTOR', 'MANUAL')),
  CONSTRAINT business_prefill_method_ck
    CHECK (source_method IN ('QR', 'BARCODE', 'COMMERCIAL_REGISTRATION', 'DOCUMENT', 'OFFICIAL_CONNECTOR', 'MANUAL')),
  CONSTRAINT business_prefill_status_ck
    CHECK (status IN ('PREFILL_PENDING_CONFIRMATION', 'SOURCE_PENDING', 'PREFILLED', 'CONFIRMED', 'REJECTED', 'EXPIRED'))
);
CREATE INDEX IF NOT EXISTS business_prefill_requests_tenant_status_idx
  ON business_prefill_requests (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS business_role_templates (
  template_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  role_key varchar(64) NOT NULL,
  display_name varchar(128) NOT NULL,
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  scope_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_system_template boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true,
  disabled_at timestamptz,
  disabled_by integer,
  created_by integer NOT NULL,
  updated_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_role_templates_role_key_ck
    CHECK (role_key ~ '^[a-z][a-z0-9_]{1,62}$'),
  CONSTRAINT business_role_templates_no_platform_owner_ck
    CHECK (role_key <> 'platform_owner')
);
CREATE UNIQUE INDEX IF NOT EXISTS business_role_templates_tenant_role_key_uq
  ON business_role_templates (tenant_id, role_key)
  WHERE disabled_at IS NULL;
CREATE INDEX IF NOT EXISTS business_role_templates_tenant_enabled_idx
  ON business_role_templates (tenant_id, is_enabled, created_at);

CREATE TABLE IF NOT EXISTS business_passports (
  passport_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  short_code varchar(32) NOT NULL,
  token_hash char(64) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'ACTIVE',
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  revoked_by integer,
  issued_by integer NOT NULL,
  source_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  mapping_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  branch_profile_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  intake_config_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_passports_status_ck
    CHECK (status IN ('ACTIVE', 'USED', 'EXPIRED', 'REVOKED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS business_passports_short_code_uq
  ON business_passports (short_code);
CREATE INDEX IF NOT EXISTS business_passports_tenant_status_idx
  ON business_passports (tenant_id, status, expires_at DESC);

CREATE TABLE IF NOT EXISTS source_mirror_connections (
  connection_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  source_label varchar(128) NOT NULL,
  source_method varchar(32) NOT NULL,
  source_registry_id varchar(128),
  connection_state varchar(32) NOT NULL DEFAULT 'DRAFT',
  access_mode varchar(16) NOT NULL DEFAULT 'READ_ONLY',
  write_back_enabled boolean NOT NULL DEFAULT false,
  branch_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  mapping_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  import_config_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_snapshot_hash char(64),
  created_by integer NOT NULL,
  approved_by integer,
  approved_at timestamptz,
  disabled_at timestamptz,
  disabled_by integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT source_mirror_method_ck
    CHECK (source_method IN ('API', 'READ_ONLY_DB', 'CSV', 'EXCEL', 'SFTP', 'WEBHOOK', 'LOCAL_AGENT', 'POS', 'ACCOUNTING', 'BACKUP', 'PASSPORT', 'MANUAL', 'DOCUMENT', 'GPS_IOT', 'CAMERA_NVR')),
  CONSTRAINT source_mirror_state_ck
    CHECK (connection_state IN ('DRAFT', 'DISCOVERED', 'SNAPSHOT_READY', 'MAPPING_READY', 'DRY_RUN_COMPLETE', 'REVIEW_REQUIRED', 'APPROVED', 'DISABLED')),
  CONSTRAINT source_mirror_read_only_ck
    CHECK (access_mode = 'READ_ONLY' AND write_back_enabled = false)
);
CREATE UNIQUE INDEX IF NOT EXISTS source_mirror_connections_tenant_label_uq
  ON source_mirror_connections (tenant_id, source_label)
  WHERE disabled_at IS NULL;
CREATE INDEX IF NOT EXISTS source_mirror_connections_tenant_state_idx
  ON source_mirror_connections (tenant_id, connection_state, created_at DESC);

CREATE TABLE IF NOT EXISTS compliance_credentials (
  credential_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  owner_entity_type varchar(48) NOT NULL,
  owner_entity_ref varchar(128) NOT NULL,
  credential_type varchar(64) NOT NULL,
  issuer varchar(255),
  reference_hash char(64),
  issued_at date,
  expires_at date,
  verification_state varchar(24) NOT NULL DEFAULT 'PENDING',
  verification_source varchar(32) NOT NULL DEFAULT 'MANUAL',
  attachment_reference varchar(255),
  attachment_hash char(64),
  source_reference varchar(255),
  alert_rules jsonb NOT NULL DEFAULT '{"days":[90,30]}'::jsonb,
  created_by integer NOT NULL,
  verified_by integer,
  verified_at timestamptz,
  archived_at timestamptz,
  archived_by integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT compliance_credentials_type_ck
    CHECK (credential_type IN ('COMMERCIAL_REGISTRATION', 'MUNICIPAL_LICENSE', 'VAT', 'IQAMA', 'WORK_PERMIT', 'DRIVING_LICENSE', 'HEALTH_CERTIFICATE', 'VEHICLE_REGISTRATION', 'INSURANCE', 'PROFESSIONAL_PERMIT', 'OTHER')),
  CONSTRAINT compliance_credentials_state_ck
    CHECK (verification_state IN ('PENDING', 'VERIFYING', 'VERIFIED', 'REJECTED', 'EXPIRED', 'REVOKED', 'ARCHIVED')),
  CONSTRAINT compliance_credentials_source_ck
    CHECK (verification_source IN ('OFFICIAL_CONNECTOR', 'DOCUMENT', 'MANUAL', 'SOURCE_MIRROR'))
);
CREATE INDEX IF NOT EXISTS compliance_credentials_tenant_expiry_idx
  ON compliance_credentials (tenant_id, verification_state, expires_at);

CREATE TABLE IF NOT EXISTS business_onboarding_audit_log (
  id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  action varchar(96) NOT NULL,
  actor_id integer NOT NULL,
  correlation_id uuid NOT NULL,
  subject_type varchar(64) NOT NULL,
  subject_ref varchar(128),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS business_onboarding_audit_tenant_idx
  ON business_onboarding_audit_log (tenant_id, created_at DESC);

COMMIT;
