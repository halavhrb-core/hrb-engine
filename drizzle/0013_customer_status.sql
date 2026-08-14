-- ════════════════════════════════════════════════════════════════════════════
-- customers.status
--
-- server/routers/customers.ts filters on customers.status in two places:
-- shipmentOptions, which lists the customers a new consignment may be raised
-- against, and stats, which counts active customers. The deployed table has no
-- such column, so both queries could not compile.
--
-- Dropping the predicate was the easy option and the wrong one: it would mean a
-- customer suspended for non-payment, held under an open insurance dispute, or
-- blocked pending a compliance review still appears as a valid choice for a new
-- shipment. Deleting such customers is not an alternative either — shipment and
-- invoice rows reference them, and removing the row severs the audit trail that
-- data-protection and accounting rules require be kept.
--
-- The reasoning is recorded in release-evidence/CUSTOMER_STATUS_DECISION.md.
--
-- Default 'active' so every existing customer keeps working unchanged. The
-- permitted values are constrained in the database rather than in code, so an
-- unrecognised status cannot be written even by a programming error.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "status" varchar(16) DEFAULT 'active' NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_status_check') THEN
    ALTER TABLE "customers"
      ADD CONSTRAINT "customers_status_check"
      -- active     may be shipped against
      -- suspended  temporary hold: non-payment, open claim dispute
      -- blocked    compliance or regulatory hold
      -- inactive   no longer trading; record retained
      CHECK ("status" IN ('active', 'suspended', 'blocked', 'inactive'));
  END IF;
END $$;

-- shipmentOptions and stats both read (tenant_id, status).
CREATE INDEX IF NOT EXISTS "customers_tenant_status_idx"
  ON "customers" ("tenant_id", "status");
