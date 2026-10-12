-- 0069_retail_goods_receipt_idempotency.sql
-- Safe retry key for goods receipts. Existing receipts remain valid; new callers may
-- supply a UUID idempotency key so network retries cannot create duplicate receipts.

ALTER TABLE retail_goods_receipts
  ADD COLUMN IF NOT EXISTS idempotency_key uuid;

CREATE UNIQUE INDEX IF NOT EXISTS retail_goods_receipts_tenant_idempotency_uq
  ON retail_goods_receipts (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
