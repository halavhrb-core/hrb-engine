-- 0048_retail_connector_provider_catalog.sql
-- Keep the connector contract taxonomy generic: a tenant chooses its own vendor
-- label, while HRB enforces a constrained source category and read-only evidence.

ALTER TABLE retail_connector_contracts
  ADD COLUMN IF NOT EXISTS provider_label varchar(160);

ALTER TABLE retail_connector_contracts
  DROP CONSTRAINT IF EXISTS retail_connector_contracts_provider_key_check;

ALTER TABLE retail_connector_contracts
  ADD CONSTRAINT retail_connector_contracts_provider_key_check CHECK (
    provider_key IN ('SHAMEL','GENERIC_POS','GENERIC_ERP','ONVIF_NVR','IOT_SENSOR','SIGNED_EXPORT','CUSTOM_READONLY')
  );

ALTER TABLE retail_connector_contracts
  ADD CONSTRAINT retail_connector_contract_provider_label_ck CHECK (
    provider_label IS NULL OR length(trim(provider_label)) >= 2
  );

-- Existing contracts remain valid.  New owner-created contracts require the label
-- at the application boundary; no URL, token, camera stream, or credential is
-- stored in this table.
