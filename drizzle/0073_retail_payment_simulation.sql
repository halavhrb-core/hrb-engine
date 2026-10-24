-- 0073_retail_payment_simulation.sql
-- Durable cashier/payment simulation only. No provider call, collection,
-- cardholder data, invoice, stock movement or customer record is created here.
BEGIN;

CREATE TABLE IF NOT EXISTS retail_payment_simulation_attempts (
  payment_attempt_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  order_id varchar(128) NOT NULL,
  terminal_id varchar(128) NOT NULL,
  idempotency_key varchar(128) NOT NULL,
  request_sha256 char(64) NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  state varchar(16) NOT NULL DEFAULT 'REQUESTED' CHECK (state IN (
    'REQUESTED','APPROVED','DECLINED','CANCELLED','UNKNOWN'
  )),
  last_result varchar(16) CHECK (last_result IS NULL OR last_result IN (
    'SUCCESS','DECLINED','CANCELLED','TIMEOUT','DISCONNECTED'
  )),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_payment_sim_attempt_tenant_id_uq UNIQUE (tenant_id,payment_attempt_id),
  CONSTRAINT retail_payment_sim_attempt_key_uq UNIQUE (tenant_id,idempotency_key),
  CONSTRAINT retail_payment_sim_attempt_hash_ck CHECK (request_sha256 ~ '^[a-f0-9]{64}$')
);
CREATE INDEX IF NOT EXISTS retail_payment_sim_attempt_order_idx
  ON retail_payment_simulation_attempts(tenant_id,order_id,created_at DESC);
CREATE INDEX IF NOT EXISTS retail_payment_sim_attempt_terminal_idx
  ON retail_payment_simulation_attempts(tenant_id,terminal_id,created_at DESC);

CREATE TABLE IF NOT EXISTS retail_payment_simulation_events (
  event_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  payment_attempt_id uuid NOT NULL,
  callback_key varchar(128) NOT NULL,
  event_type varchar(24) NOT NULL CHECK (event_type IN (
    'ATTEMPT_CREATED','RESULT_RECORDED','RECEIPT_ISSUED'
  )),
  result_code varchar(16) CHECK (result_code IS NULL OR result_code IN (
    'SUCCESS','DECLINED','CANCELLED','TIMEOUT','DISCONNECTED'
  )),
  state_after varchar(16) NOT NULL CHECK (state_after IN (
    'REQUESTED','APPROVED','DECLINED','CANCELLED','UNKNOWN'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_payment_sim_event_attempt_fk FOREIGN KEY (tenant_id,payment_attempt_id)
    REFERENCES retail_payment_simulation_attempts(tenant_id,payment_attempt_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_payment_sim_event_callback_uq UNIQUE (tenant_id,payment_attempt_id,callback_key)
);
CREATE INDEX IF NOT EXISTS retail_payment_sim_event_readback_idx
  ON retail_payment_simulation_events(tenant_id,payment_attempt_id,created_at,event_id);

CREATE TABLE IF NOT EXISTS retail_payment_simulation_receipts (
  receipt_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  payment_attempt_id uuid NOT NULL,
  order_id varchar(128) NOT NULL,
  receipt_number varchar(64) NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_payment_sim_receipt_attempt_fk FOREIGN KEY (tenant_id,payment_attempt_id)
    REFERENCES retail_payment_simulation_attempts(tenant_id,payment_attempt_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_payment_sim_receipt_attempt_uq UNIQUE (tenant_id,payment_attempt_id),
  CONSTRAINT retail_payment_sim_receipt_order_uq UNIQUE (tenant_id,order_id),
  CONSTRAINT retail_payment_sim_receipt_number_uq UNIQUE (tenant_id,receipt_number)
);

CREATE OR REPLACE FUNCTION prevent_retail_payment_simulation_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'RETAIL_PAYMENT_SIMULATION_EVENTS_ARE_APPEND_ONLY';
END;
$$;
DROP TRIGGER IF EXISTS retail_payment_simulation_events_immutable ON retail_payment_simulation_events;
CREATE TRIGGER retail_payment_simulation_events_immutable
BEFORE UPDATE OR DELETE ON retail_payment_simulation_events
FOR EACH ROW EXECUTE FUNCTION prevent_retail_payment_simulation_event_mutation();

COMMIT;
