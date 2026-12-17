BEGIN;

CREATE TABLE IF NOT EXISTS commerce_order_inbox (
  inbox_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  provider varchar(16) NOT NULL,
  connection_id bigint NOT NULL REFERENCES integration_registry(id) ON DELETE RESTRICT,
  external_event_id varchar(190) NOT NULL,
  external_order_id varchar(128) NOT NULL,
  contract_version varchar(32) NOT NULL,
  occurred_at timestamptz NOT NULL,
  currency char(3) NOT NULL,
  branch_ref varchar(96) NOT NULL,
  payload_sha256 char(64) NOT NULL,
  normalized_order jsonb NOT NULL,
  state varchar(32) NOT NULL DEFAULT 'PENDING_REVIEW',
  inventory_state varchar(32) NOT NULL DEFAULT 'PENDING_REVIEW',
  accounting_state varchar(32) NOT NULL DEFAULT 'PENDING_REVIEW',
  payment_state varchar(32) NOT NULL DEFAULT 'NOT_REQUESTED',
  source_mode varchar(16) NOT NULL DEFAULT 'SYNTHETIC',
  created_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_order_inbox_event_uq
    UNIQUE (tenant_id, connection_id, external_event_id),
  CONSTRAINT commerce_order_inbox_provider_ck CHECK (provider = 'SALLA'),
  CONSTRAINT commerce_order_inbox_contract_ck CHECK (contract_version = 'commerce.order.v1'),
  CONSTRAINT commerce_order_inbox_digest_ck CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT commerce_order_inbox_state_ck CHECK (state = 'PENDING_REVIEW'),
  CONSTRAINT commerce_order_inbox_inventory_ck CHECK (inventory_state = 'PENDING_REVIEW'),
  CONSTRAINT commerce_order_inbox_accounting_ck CHECK (accounting_state = 'PENDING_REVIEW'),
  CONSTRAINT commerce_order_inbox_payment_ck CHECK (payment_state = 'NOT_REQUESTED'),
  CONSTRAINT commerce_order_inbox_source_ck CHECK (source_mode = 'SYNTHETIC')
);

CREATE OR REPLACE FUNCTION enforce_commerce_order_inbox_scope()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM integration_registry i
    WHERE i.id = NEW.connection_id
      AND i.tenant_id = NEW.tenant_id
      AND i.integration_type = 'salla'
      AND i.status = 'AUTH_VERIFIED'
      AND i.last_check_result = 'AUTH_OK_NO_SYNC'
  ) THEN
    RAISE EXCEPTION 'commerce connection must be an identity-verified Salla connection in the same tenant'
      USING ERRCODE = '23503';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM users u
    WHERE u.id = NEW.created_by
      AND u.tenant_id = NEW.tenant_id
      AND u.status = 'active'
  ) THEN
    RAISE EXCEPTION 'commerce inbox actor must be active in the same tenant'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS commerce_order_inbox_scope_trg ON commerce_order_inbox;
CREATE TRIGGER commerce_order_inbox_scope_trg
BEFORE INSERT OR UPDATE OF tenant_id, connection_id, created_by
ON commerce_order_inbox
FOR EACH ROW
EXECUTE FUNCTION enforce_commerce_order_inbox_scope();

CREATE INDEX IF NOT EXISTS commerce_order_inbox_review_idx
  ON commerce_order_inbox(tenant_id, created_at DESC, inbox_id)
  WHERE state = 'PENDING_REVIEW';

COMMIT;
