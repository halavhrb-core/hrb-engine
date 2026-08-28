-- 0047_retail_connector_contracts.sql
-- Provider contracts are evidence records only. They never contain endpoint URLs,
-- credentials, camera media, or a promise of live connectivity.

CREATE TABLE IF NOT EXISTS retail_connector_contracts (
  contract_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  profile_id uuid NOT NULL,
  provider_key varchar(48) NOT NULL CHECK (provider_key IN ('SHAMEL','GENERIC_POS','ONVIF_NVR','IOT_SENSOR','SIGNED_EXPORT')),
  adapter_mode varchar(32) NOT NULL CHECK (adapter_mode IN ('READ_ONLY_API','SIGNED_EXPORT','LOCAL_AGENT','WEBHOOK')),
  state varchar(32) NOT NULL DEFAULT 'PENDING_VENDOR_EVIDENCE' CHECK (state IN ('PENDING_VENDOR_EVIDENCE','SYNTHETIC_TEST_READY','APPROVED_READ_ONLY','DISABLED','REVOKED')),
  documentation_hash char(64),
  approved_adapter_ref varchar(128),
  synthetic_tested_at timestamptz,
  approved_by integer,
  approved_at timestamptz,
  disabled_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_connector_contract_tenant_contract_uq UNIQUE (tenant_id, contract_id),
  CONSTRAINT retail_connector_contract_tenant_profile_uq UNIQUE (tenant_id, profile_id),
  CONSTRAINT retail_connector_contract_profile_fk FOREIGN KEY (tenant_id, profile_id)
    REFERENCES operational_source_profiles(tenant_id, profile_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_connector_contract_evidence_for_approval_ck CHECK (
    state NOT IN ('APPROVED_READ_ONLY') OR (documentation_hash IS NOT NULL AND synthetic_tested_at IS NOT NULL AND approved_adapter_ref IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS retail_connector_contracts_tenant_state_idx
  ON retail_connector_contracts(tenant_id, state, created_at DESC);

-- An operational profile may become ACTIVE only after a matching approved owner
-- authorization, adapter evidence and synthetic test.  `ACTIVE` remains a local
-- readiness state, never a claim that a vendor was contacted.
