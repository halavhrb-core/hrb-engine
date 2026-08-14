-- ════════════════════════════════════════════════════════════════════════════
-- shipments.insurance_active and shipments.insurance_policy_ref
--
-- server/routers/shipments.ts already writes both fields on creation:
--
--     await db.insert(shipments).values({
--       ...input, tenantId, shipmentNumber,
--       insuranceActive: false,
--       insurancePolicyRef: null,
--     });
--
-- Neither column exists on the deployed table, so the on-demand cover mechanism
-- the code was written for could never activate — the write either fails or
-- silently discards the two fields.
--
-- These two columns are the link between the insurance tables added in
-- 0012_tracking_incidents_insurance.sql and the consignment itself, which is
-- where cover is actually bought:
--
--     digital waybill issued
--       -> GPS position verified          (trip_tracking)
--       -> insurance_active set true and
--          insurance_policy_ref pinned    (insurance_policies)
--       -> incident recorded              (incidents)
--       -> claim raised against a proven
--          policy rather than an asserted
--          one                            (insurance_claims)
--
-- Without them the evidence chain breaks at its most important link: cover is
-- bought per consignment, not per platform.
--
-- insurance_policy_ref is a reference rather than a foreign key to
-- insurance_policies because a shipment must retain the policy reference it was
-- covered under even after that policy row is renewed or superseded; a
-- cascading or nullifying constraint would erase the historical fact a claim
-- depends on.
--
-- shipment_number is deliberately not added: the deployed table already has
-- trackingnumber, which serves the same purpose, and a second column with the
-- same meaning would only invite the two to diverge.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE "shipments"
  ADD COLUMN IF NOT EXISTS "insurance_active" boolean DEFAULT false NOT NULL;

ALTER TABLE "shipments"
  ADD COLUMN IF NOT EXISTS "insurance_policy_ref" varchar(100);

-- The moment cover took effect. Separate from created_at because a consignment
-- may be raised before cover is activated, and a claim turns on when cover
-- began, not when the record was entered.
ALTER TABLE "shipments"
  ADD COLUMN IF NOT EXISTS "insurance_activated_at" timestamp;

-- Declared cargo value at the time of cover, so a later edit to `value` cannot
-- retroactively change what was insured.
ALTER TABLE "shipments"
  ADD COLUMN IF NOT EXISTS "insured_value" numeric(14, 2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'shipments_insurance_ref_present') THEN
    ALTER TABLE "shipments"
      ADD CONSTRAINT "shipments_insurance_ref_present"
      -- Active cover must name the policy it runs under. Cover that cannot say
      -- which policy backs it is not evidence of anything.
      CHECK ("insurance_active" = false OR "insurance_policy_ref" IS NOT NULL);
  END IF;
END $$;

-- Serves "which consignments of this tenant are currently covered".
CREATE INDEX IF NOT EXISTS "shipments_tenant_insurance_idx"
  ON "shipments" ("tenant_id", "insurance_active")
  WHERE "insurance_active" = true;
