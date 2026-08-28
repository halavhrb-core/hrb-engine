-- 0052_retail_closure_partner_api.sql
-- Scoped partner/developer access for the existing closure engine.
-- Additive only; no external secrets or payload bodies are persisted here.
-- Rerunnable because canonical deployment reapplies migrations on a disposable
-- production clone before the same ordered set can reach production.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS api_keys_tenant_id_id_uq ON api_keys(tenant_id, id);

ALTER TABLE retail_closure_observations
  ADD COLUMN IF NOT EXISTS actor_api_key_id integer;
ALTER TABLE retail_closure_connector_receipts
  ADD COLUMN IF NOT EXISTS actor_api_key_id integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'retail_closure_observations_api_key_fk'
      AND conrelid = 'retail_closure_observations'::regclass
  ) THEN
    ALTER TABLE retail_closure_observations
      ADD CONSTRAINT retail_closure_observations_api_key_fk
      FOREIGN KEY (tenant_id, actor_api_key_id)
      REFERENCES api_keys(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'retail_closure_connector_receipts_api_key_fk'
      AND conrelid = 'retail_closure_connector_receipts'::regclass
  ) THEN
    ALTER TABLE retail_closure_connector_receipts
      ADD CONSTRAINT retail_closure_connector_receipts_api_key_fk
      FOREIGN KEY (tenant_id, actor_api_key_id)
      REFERENCES api_keys(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS retail_partner_key_grants (
  grant_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  api_key_id integer NOT NULL,
  allowed_scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  requests_per_minute integer NOT NULL DEFAULT 60 CHECK (requests_per_minute BETWEEN 1 AND 1000),
  status varchar(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED','EXPIRED')),
  valid_from timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  granted_by integer NOT NULL,
  revoked_by integer,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_partner_key_grants_tenant_key_uq UNIQUE (tenant_id, api_key_id),
  CONSTRAINT retail_partner_key_grants_scope_array_ck CHECK (jsonb_typeof(allowed_scopes)='array'),
  CONSTRAINT retail_partner_key_grants_expiry_ck CHECK (expires_at > valid_from),
  CONSTRAINT retail_partner_key_grants_key_fk FOREIGN KEY (tenant_id, api_key_id)
    REFERENCES api_keys(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_partner_key_grants_active_idx
  ON retail_partner_key_grants(tenant_id, status, expires_at);

CREATE TABLE IF NOT EXISTS retail_closure_partner_api_usage (
  usage_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  api_key_id integer NOT NULL,
  closure_id uuid,
  required_scope varchar(96) NOT NULL,
  request_digest char(64) NOT NULL,
  http_method varchar(8) NOT NULL,
  endpoint varchar(160) NOT NULL,
  outcome varchar(24) NOT NULL CHECK (outcome IN ('ACCEPTED','REJECTED','RATE_LIMITED','VALIDATION_FAILED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_closure_partner_usage_key_fk FOREIGN KEY (tenant_id, api_key_id)
    REFERENCES api_keys(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_closure_partner_usage_session_fk FOREIGN KEY (tenant_id, closure_id)
    REFERENCES retail_closure_sessions(tenant_id, closure_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_closure_partner_api_usage_rate_idx
  ON retail_closure_partner_api_usage(tenant_id, api_key_id, created_at DESC);
CREATE INDEX IF NOT EXISTS retail_closure_partner_api_usage_closure_idx
  ON retail_closure_partner_api_usage(tenant_id, closure_id, created_at DESC);

COMMIT;