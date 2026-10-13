-- Tenant-scoped WhatsApp Business account mapping and encrypted inbox events.
-- Additive only. No account is activated and no outbound message is sent here.

BEGIN;

CREATE TABLE IF NOT EXISTS whatsapp_business_accounts (
  account_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  waba_id varchar(64) NOT NULL,
  phone_number_id varchar(64) NOT NULL,
  display_phone_number varchar(32),
  verified_name varchar(256),
  status varchar(24) NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_business_accounts_status_check
    CHECK (status IN ('PENDING','ACTIVE','SUSPENDED','REVOKED')),
  CONSTRAINT whatsapp_business_accounts_waba_digits_check
    CHECK (waba_id ~ '^[0-9]{5,32}$'),
  CONSTRAINT whatsapp_business_accounts_phone_digits_check
    CHECK (phone_number_id ~ '^[0-9]{5,32}$'),
  CONSTRAINT whatsapp_business_accounts_phone_unique
    UNIQUE (phone_number_id),
  CONSTRAINT whatsapp_business_accounts_tenant_identity_unique
    UNIQUE (tenant_id, waba_id, phone_number_id)
);

CREATE INDEX IF NOT EXISTS whatsapp_business_accounts_tenant_idx
  ON whatsapp_business_accounts (tenant_id, status);

CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  event_id varchar(256) NOT NULL,
  phone_number_id varchar(64) NOT NULL
    REFERENCES whatsapp_business_accounts(phone_number_id) ON DELETE RESTRICT,
  waba_id varchar(64) NOT NULL,
  event_kind varchar(16) NOT NULL,
  message_id varchar(256) NOT NULL,
  conversation_id varchar(256),
  sender_wa_id varchar(32),
  recipient_wa_id varchar(32),
  message_type varchar(32),
  delivery_status varchar(32),
  occurred_at timestamptz NOT NULL,
  content_encrypted text,
  payload_sha256 char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_webhook_events_kind_check
    CHECK (event_kind IN ('MESSAGE','STATUS')),
  CONSTRAINT whatsapp_webhook_events_status_check
    CHECK (delivery_status IS NULL OR delivery_status IN
      ('sent','delivered','read','failed','deleted')),
  CONSTRAINT whatsapp_webhook_events_identity
    PRIMARY KEY (tenant_id, event_id)
);

CREATE INDEX IF NOT EXISTS whatsapp_webhook_events_inbox_idx
  ON whatsapp_webhook_events (tenant_id, occurred_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS whatsapp_webhook_events_conversation_idx
  ON whatsapp_webhook_events (tenant_id, conversation_id, occurred_at DESC)
  WHERE conversation_id IS NOT NULL;

COMMIT;
