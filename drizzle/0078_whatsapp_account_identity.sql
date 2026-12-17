-- Bind every WhatsApp inbox row to the exact tenant, WABA and phone account.
-- Additive only. No account is activated and no outbound message is sent here.

BEGIN;

ALTER TABLE whatsapp_webhook_events
  ADD CONSTRAINT whatsapp_webhook_events_payload_digest_ck
  CHECK (payload_sha256 ~ '^[0-9a-f]{64}$') NOT VALID;

ALTER TABLE whatsapp_webhook_events
  VALIDATE CONSTRAINT whatsapp_webhook_events_payload_digest_ck;

ALTER TABLE whatsapp_webhook_events
  ADD CONSTRAINT whatsapp_webhook_events_account_identity_fk
  FOREIGN KEY (tenant_id, waba_id, phone_number_id)
  REFERENCES whatsapp_business_accounts (tenant_id, waba_id, phone_number_id)
  ON DELETE RESTRICT
  NOT VALID;

ALTER TABLE whatsapp_webhook_events
  VALIDATE CONSTRAINT whatsapp_webhook_events_account_identity_fk;

COMMIT;
