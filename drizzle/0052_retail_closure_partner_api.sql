-- 0052_retail_closure_partner_api.sql
-- Scoped partner/developer access for the existing closure engine.
-- Additive only; no external secrets or payload bodies are persisted here.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS api_keys_tenant_id_id_uq ON api_keys(tenant_id, id);

ALTER TABLE retail_closure_observations
  ADD COLUMN IF NOT EXISTS actor_api_key_id integer;
ALTER TABLE retail_closure_connector_receipts
  ADD COLUMN IF NOT EXISTS actor_api_key_id integer;

ALTER TABLE retail_closure_observations
  DROP CONSTRAINT IF EXISTS retail_closure_observations_api_key_fk;
ALTER TABLE retail_closure_observations
  ADD CONSTRAINT retail_closure_observations_api_key_fk
  FOREIGN KEY (tenant_id, actor_api_key_id)
  REFERENCES api_keys(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT;

ALTER TABLE retail_closure_connector_receipts
  DROP CONSTRAINT IF EXISTS retail_closure_connector_receipts_api_key_fk;
ALTER TABLE retail_closure_connector_receipts
  ADD CONSTRAINT retail_closure_connector_receipts_api_key_fk
  FOREIGN KEY (tenant_id, actor_api_key_id)
  REFERENCES api_keys(tenant_id, id) ON UPDATE RESTRICT ON DELETE RESTRICT;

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