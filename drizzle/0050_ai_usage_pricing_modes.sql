-- 0050_ai_usage_pricing_modes.sql
-- Additive AI billing metadata for token-, request-, and minute-priced providers.
-- PostgreSQL only. No DROP/DELETE/destructive rewrite.

BEGIN;

ALTER TABLE ai_providers
  ADD COLUMN IF NOT EXISTS pricing_mode varchar(24) NOT NULL DEFAULT 'token',
  ADD COLUMN IF NOT EXISTS cost_per_request_sar numeric(18,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cost_per_minute_sar numeric(18,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS input_cost_per_1m_tokens_sar numeric(18,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS output_cost_per_1m_tokens_sar numeric(18,6) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ai_providers_pricing_mode_chk'
  ) THEN
    ALTER TABLE ai_providers
      ADD CONSTRAINT ai_providers_pricing_mode_chk
      CHECK (pricing_mode IN ('token', 'request', 'minute'));
  END IF;
END $$;

ALTER TABLE ai_usage_log
  ADD COLUMN IF NOT EXISTS billing_unit varchar(24) NOT NULL DEFAULT 'token',
  ADD COLUMN IF NOT EXISTS billable_quantity numeric(18,6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cost_source varchar(32) NOT NULL DEFAULT 'configured_estimate';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ai_usage_billing_unit_chk'
  ) THEN
    ALTER TABLE ai_usage_log
      ADD CONSTRAINT ai_usage_billing_unit_chk
      CHECK (billing_unit IN ('token', 'request', 'minute', 'reported'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS ai_usage_tenant_billing_created_idx
  ON ai_usage_log (tenant_id, billing_unit, created_at DESC);

COMMIT;
