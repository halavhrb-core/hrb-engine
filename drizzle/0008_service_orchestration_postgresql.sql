-- HRB ENGINE durable service orchestration on PostgreSQL.
-- Selective port of unique orchestration capabilities from iixaiw-codex/execute-service-catalog-inventory.
-- Additive/idempotent; no DROP/DELETE/seed data.

BEGIN;

CREATE TABLE IF NOT EXISTS service_catalog (
  service_key varchar(128) PRIMARY KEY,
  name_ar varchar(200) NOT NULL,
  name_en varchar(200) NOT NULL,
  required_permission varchar(128) NOT NULL,
  provider_kind varchar(32),
  requirements jsonb,
  estimated_cost jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenant_services (
  tenant_id varchar(64) NOT NULL,
  service_key varchar(128) NOT NULL REFERENCES service_catalog(service_key) ON DELETE RESTRICT,
  status varchar(32) NOT NULL CHECK (status IN ('AVAILABLE','ENABLED','NEEDS_SETUP','NEEDS_CONNECTOR','NEEDS_SUBSCRIPTION','DISABLED','FORBIDDEN')),
  provider_id varchar(128),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, service_key)
);
CREATE INDEX IF NOT EXISTS tenant_services_status_idx ON tenant_services (tenant_id, status);

CREATE TABLE IF NOT EXISTS provider_registry (
  provider_id varchar(128) PRIMARY KEY,
  tenant_id varchar(64),
  kind varchar(32) NOT NULL,
  adapter varchar(128) NOT NULL,
  secret_ref varchar(512),
  enabled boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 100,
  timeout_ms integer NOT NULL DEFAULT 5000 CHECK (timeout_ms BETWEEN 100 AND 120000),
  max_attempts integer NOT NULL DEFAULT 2 CHECK (max_attempts BETWEEN 1 AND 3),
  failure_threshold integer NOT NULL DEFAULT 3 CHECK (failure_threshold BETWEEN 1 AND 20),
  cooldown_ms integer NOT NULL DEFAULT 30000 CHECK (cooldown_ms BETWEEN 1000 AND 3600000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provider_registry_tenant_kind_idx ON provider_registry (tenant_id, kind, enabled, priority);

CREATE TABLE IF NOT EXISTS service_jobs (
  job_id varchar(128) NOT NULL,
  tenant_id varchar(64) NOT NULL,
  user_id varchar(256) NOT NULL,
  service_key varchar(128) NOT NULL REFERENCES service_catalog(service_key) ON DELETE RESTRICT,
  idempotency_key varchar(128) NOT NULL,
  status varchar(32) NOT NULL CHECK (status IN ('PENDING_APPROVAL','QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED')),
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 3),
  approval_id varchar(128),
  error_code varchar(64),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, job_id),
  UNIQUE (tenant_id, service_key, idempotency_key)
);
CREATE INDEX IF NOT EXISTS service_jobs_status_idx ON service_jobs (tenant_id, status, updated_at);

CREATE TABLE IF NOT EXISTS service_usage_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  user_id varchar(256) NOT NULL,
  job_id varchar(128) NOT NULL,
  provider_id varchar(128) NOT NULL,
  quantity numeric(18,6) NOT NULL CHECK (quantity >= 0),
  unit varchar(32) NOT NULL,
  cost_minor bigint NOT NULL CHECK (cost_minor >= 0),
  currency char(3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_usage_tenant_created_idx ON service_usage_ledger (tenant_id, created_at);

CREATE TABLE IF NOT EXISTS subscription_requirements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  service_key varchar(128) NOT NULL REFERENCES service_catalog(service_key) ON DELETE RESTRICT,
  provider_kind varchar(32) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SUBMITTED','FULFILLED','REJECTED')),
  requested_by varchar(256) NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscription_tenant_status_idx ON subscription_requirements (tenant_id, status);

CREATE TABLE IF NOT EXISTS service_audit_events (
  tenant_id varchar(64) NOT NULL,
  sequence bigint NOT NULL,
  actor_id varchar(256) NOT NULL,
  action varchar(128) NOT NULL,
  resource_type varchar(64) NOT NULL,
  resource_id varchar(128) NOT NULL,
  outcome varchar(16) NOT NULL CHECK (outcome IN ('ALLOWED','DENIED','FAILED')),
  metadata jsonb,
  previous_hash char(64) NOT NULL,
  event_hash char(64) NOT NULL,
  occurred_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, sequence),
  UNIQUE (tenant_id, event_hash)
);
CREATE INDEX IF NOT EXISTS service_audit_tenant_time_idx ON service_audit_events (tenant_id, occurred_at);

COMMIT;
