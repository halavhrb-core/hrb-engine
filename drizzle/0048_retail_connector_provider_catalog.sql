-- 0048_retail_connector_provider_catalog.sql
-- Keep the connector contract taxonomy generic: a tenant chooses its own vendor
-- label, while HRB enforces a constrained source category and read-only evidence.
-- Rerunnable because the canonical deployment gate reapplies migrations to a
-- production clone and then to production after all gates pass.

ALTER TABLE retail_connector_contracts
  ADD COLUMN IF NOT EXISTS provider_label varchar(160);

-- This check is deliberately replaced because 0047 created the narrower
-- provider taxonomy. Reapplying 0048 leaves the same final definition.
ALTER TABLE retail_connector_contracts
  DROP CONSTRAINT IF EXISTS retail_connector_contracts_provider_key_check;

ALTER TABLE retail_connector_contracts
  ADD CONSTRAINT retail_connector_contracts_provider_key_check CHECK (
    provider_key IN ('SHAMEL','GENERIC_POS','GENERIC_ERP','ONVIF_NVR','IOT_SENSOR','SIGNED_EXPORT','CUSTOM_READONLY')
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'retail_connector_contract_provider_label_ck'
      AND conrelid = 'retail_connector_contracts'::regclass
  ) THEN
    ALTER TABLE retail_connector_contracts
      ADD CONSTRAINT retail_connector_contract_provider_label_ck CHECK (
        provider_label IS NULL OR length(trim(provider_label)) >= 2
      );
  END IF;
END $$;

-- Existing contracts remain valid. New owner-created contracts require the label
-- at the application boundary; no URL, token, camera stream, or credential is
-- stored in this table.