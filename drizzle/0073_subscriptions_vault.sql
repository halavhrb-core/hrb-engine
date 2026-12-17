-- 0073: platform subscription vault. Additive. No production rows are loaded.

BEGIN;

CREATE TABLE IF NOT EXISTS subscription_items (
  id uuid PRIMARY KEY,
  slug varchar(128) NOT NULL,
  provider varchar(128) NOT NULL,
  title varchar(256) NOT NULL,
  category varchar(32) NOT NULL,
  billing_model varchar(32) NOT NULL,
  status varchar(32) NOT NULL,
  cost_amount_minor integer NOT NULL,
  currency varchar(8) NOT NULL,
  normalized_monthly_sar_halalas integer NOT NULL,
  wallet_balance_minor integer NOT NULL DEFAULT 0,
  auto_renew boolean NOT NULL DEFAULT false,
  renewal_at timestamptz,
  target_domain_or_account varchar(256),
  ssl_status varchar(32),
  source_type varchar(32) NOT NULL,
  last_synced_at timestamptz,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT subscription_items_slug_uq UNIQUE (slug),
  CONSTRAINT subscription_items_category_ck CHECK (category IN ('google', 'ai', 'plugin', 'infra', 'mobile')),
  CONSTRAINT subscription_items_billing_ck CHECK (billing_model IN ('seat', 'api_credit', 'hosting_domain', 'trial')),
  CONSTRAINT subscription_items_status_ck CHECK (status IN ('active', 'expiring_soon', 'expired', 'payment_declined', 'trial')),
  CONSTRAINT subscription_items_source_ck CHECK (source_type IN ('api', 'receipt_email', 'manual_verified'))
);

CREATE INDEX IF NOT EXISTS subscription_items_category_idx ON subscription_items (category);
CREATE INDEX IF NOT EXISTS subscription_items_status_idx ON subscription_items (status);
CREATE INDEX IF NOT EXISTS subscription_items_renewal_idx ON subscription_items (renewal_at);
CREATE INDEX IF NOT EXISTS subscription_items_provider_idx ON subscription_items (provider);

CREATE TABLE IF NOT EXISTS subscription_sync_receipts (
  id uuid PRIMARY KEY,
  item_id uuid REFERENCES subscription_items (id) ON DELETE RESTRICT,
  trace_id varchar(64) NOT NULL,
  connector_name varchar(64) NOT NULL,
  http_status integer,
  latency_ms integer NOT NULL,
  raw_hash varchar(64) NOT NULL,
  error_fingerprint varchar(64),
  checked_at timestamptz NOT NULL,
  check_status varchar(32) NOT NULL,
  CONSTRAINT subscription_sync_receipts_raw_hash_uq UNIQUE (raw_hash)
);

CREATE INDEX IF NOT EXISTS subscription_sync_receipts_item_idx
  ON subscription_sync_receipts (item_id, checked_at);
CREATE INDEX IF NOT EXISTS subscription_sync_receipts_connector_idx
  ON subscription_sync_receipts (connector_name, checked_at);

CREATE TABLE IF NOT EXISTS subscription_spend_approvals (
  id uuid PRIMARY KEY,
  idempotency_key varchar(128) NOT NULL,
  item_id uuid NOT NULL REFERENCES subscription_items (id) ON DELETE RESTRICT,
  action_type varchar(32) NOT NULL,
  quoted_amount_minor integer NOT NULL,
  max_allowed_minor integer NOT NULL,
  currency varchar(8) NOT NULL,
  status varchar(32) NOT NULL,
  jws_token_hash varchar(64),
  expires_at timestamptz NOT NULL,
  approved_by varchar(128),
  execution_receipt_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscription_spend_approvals_key_uq UNIQUE (idempotency_key),
  CONSTRAINT subscription_spend_approvals_action_ck CHECK (action_type IN ('renew', 'subscribe', 'topup', 'upgrade')),
  CONSTRAINT subscription_spend_approvals_status_ck CHECK (status IN ('QUOTED', 'APPROVED_ONCE', 'EXECUTED', 'BLOCKED', 'EXPIRED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS subscription_spend_approvals_jws_uq
  ON subscription_spend_approvals (jws_token_hash)
  WHERE jws_token_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS subscription_spend_approvals_item_idx
  ON subscription_spend_approvals (item_id, created_at);
CREATE INDEX IF NOT EXISTS subscription_spend_approvals_status_idx
  ON subscription_spend_approvals (status);

COMMIT;
