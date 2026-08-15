-- ════════════════════════════════════════════════════════════════════════════
-- The custody evidence chain: tracking -> incident -> claim
--
-- Three tables that wired routers import but that exist in no generation. Each
-- was searched for across the deployed database before being built; the search
-- and the justification are recorded in
-- release-evidence/MISSING_TABLES_DECISION.md.
--
--   trip_tracking     server/routers/trips.ts:5 imports it. No deployed
--                     equivalent (searched %track%, %gps%). Required because
--                     activating cargo cover is conditioned on GPS verification,
--                     and because the Transport General Authority requires
--                     effective fleet tracking of third-party goods carriers.
--
--   incidents         server/routers/dashboard.ts:5 imports it and exposes
--                     activeIncidents. No deployed equivalent — ilm_events,
--                     service_audit_events and consent_events are all system
--                     logs, with no resolved_at, severity, or vehicle link.
--                     Required because damage, loss, theft and delay are what a
--                     carrier's-liability claim is built on, and because the
--                     incident rate determines the premium.
--
--   insurance_claims  server/routers/insuranceClaims.ts is fully implemented
--                     against it — list, create, submit and summary, with the
--                     million-riyal limit and remaining-coverage arithmetic —
--                     but the table was never migrated and the router was never
--                     registered. A stale
--                     .github/workflows/generate-insurance-migration.yml shows
--                     the migration was planned and never produced.
--
-- The three are migrated together because they are one chain rather than three
-- features: a claim is only provable if it points at an incident, and an
-- incident is only provable if the trip was being tracked. That chain is the
-- evidentiary basis of a carrier's-liability policy.
--
-- Every table carries tenant_id NOT NULL with an index, matching the isolation
-- contract of the applied generation.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Trip tracking: the GPS trail ──
CREATE TABLE IF NOT EXISTS "trip_tracking" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY NOT NULL,
  "tenant_id" varchar(64) NOT NULL,
  "trip_id" integer NOT NULL,
  "shipment_id" integer,
  "vehicle_id" integer,
  -- WGS84. numeric rather than float so positions are exact and comparable;
  -- an insurance dispute turns on the recorded coordinate, not an approximation.
  "latitude" numeric(10, 7) NOT NULL,
  "longitude" numeric(10, 7) NOT NULL,
  "speed_kmh" numeric(6, 2),
  "heading_deg" numeric(5, 2),
  "accuracy_m" numeric(8, 2),
  -- recorded_at is when the device observed the position; created_at is when the
  -- platform received it. Offline buffering makes these differ, and a claim
  -- needs the observation time.
  "recorded_at" timestamp NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "source" varchar(32) DEFAULT 'device' NOT NULL,
  CONSTRAINT "trip_tracking_source_check"
    CHECK ("source" IN ('device', 'manual', 'gateway', 'estimated')),
  CONSTRAINT "trip_tracking_latitude_check"
    CHECK ("latitude" BETWEEN -90 AND 90),
  CONSTRAINT "trip_tracking_longitude_check"
    CHECK ("longitude" BETWEEN -180 AND 180)
);

CREATE INDEX IF NOT EXISTS "trip_tracking_tenant_id_idx"
  ON "trip_tracking" ("tenant_id");
-- The dominant read is "the trail of one trip in time order".
CREATE INDEX IF NOT EXISTS "trip_tracking_trip_time_idx"
  ON "trip_tracking" ("trip_id", "recorded_at" DESC);
CREATE INDEX IF NOT EXISTS "trip_tracking_shipment_idx"
  ON "trip_tracking" ("shipment_id")
  WHERE "shipment_id" IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'trip_tracking_trip_id_trips_id_fk') THEN
    ALTER TABLE "trip_tracking"
      ADD CONSTRAINT "trip_tracking_trip_id_trips_id_fk"
      FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE;
  END IF;
END $$;

-- ── 2. Incidents: what went wrong ──
CREATE TABLE IF NOT EXISTS "incidents" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY NOT NULL,
  "tenant_id" varchar(64) NOT NULL,
  "incident_number" varchar(50) NOT NULL,
  "incident_type" varchar(32) NOT NULL,
  "severity" varchar(16) DEFAULT 'medium' NOT NULL,
  "trip_id" integer,
  "shipment_id" integer,
  "vehicle_id" integer,
  "driver_id" integer,
  "occurred_at" timestamp NOT NULL,
  "reported_at" timestamp DEFAULT now() NOT NULL,
  -- resolved_at IS NULL is the definition of "active", which is exactly what
  -- dashboard.activeIncidents filters on.
  "resolved_at" timestamp,
  "location_description" varchar(255),
  "latitude" numeric(10, 7),
  "longitude" numeric(10, 7),
  "description" text,
  "estimated_loss" numeric(12, 2),
  "reported_by" varchar(64),
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "incidents_tenant_number_unique"
    UNIQUE ("tenant_id", "incident_number"),
  CONSTRAINT "incidents_type_check"
    CHECK ("incident_type" IN ('accident', 'damage', 'loss', 'theft', 'delay',
                               'breakdown', 'weather', 'other')),
  CONSTRAINT "incidents_severity_check"
    CHECK ("severity" IN ('low', 'medium', 'high', 'critical'))
);

CREATE INDEX IF NOT EXISTS "incidents_tenant_id_idx"
  ON "incidents" ("tenant_id");
-- Serves dashboard.activeIncidents directly: unresolved, newest first.
CREATE INDEX IF NOT EXISTS "incidents_active_idx"
  ON "incidents" ("tenant_id", "created_at" DESC)
  WHERE "resolved_at" IS NULL;
CREATE INDEX IF NOT EXISTS "incidents_shipment_idx"
  ON "incidents" ("shipment_id")
  WHERE "shipment_id" IS NOT NULL;

-- ── 3. Insurance claims ──
CREATE TABLE IF NOT EXISTS "insurance_claims" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY NOT NULL,
  "tenant_id" varchar(64) NOT NULL,
  "claim_number" varchar(50) NOT NULL,
  "policy_ref" varchar(100),
  "shipment_id" integer,
  -- The link that makes a claim provable rather than asserted.
  "incident_id" integer,
  "claim_type" varchar(32) NOT NULL,
  "status" varchar(32) DEFAULT 'draft' NOT NULL,
  "claimed_amount" numeric(12, 2) NOT NULL,
  "approved_amount" numeric(12, 2),
  "deductible" numeric(12, 2),
  "currency" varchar(3) DEFAULT 'SAR' NOT NULL,
  "incident_date" timestamp,
  "submitted_at" timestamp,
  "settled_at" timestamp,
  "insurer_name" varchar(150),
  "insurer_reference" varchar(100),
  "description" text,
  "rejection_reason" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "insurance_claims_tenant_number_unique"
    UNIQUE ("tenant_id", "claim_number"),
  CONSTRAINT "insurance_claims_type_check"
    CHECK ("claim_type" IN ('damage', 'loss', 'theft', 'delay', 'other')),
  CONSTRAINT "insurance_claims_status_check"
    CHECK ("status" IN ('draft', 'submitted', 'under_review', 'approved',
                        'rejected', 'paid', 'withdrawn')),
  -- A claim cannot be for nothing, and an approval cannot exceed the claim.
  CONSTRAINT "insurance_claims_amount_positive"
    CHECK ("claimed_amount" > 0),
  CONSTRAINT "insurance_claims_approved_within_claim"
    CHECK ("approved_amount" IS NULL OR "approved_amount" <= "claimed_amount")
);

CREATE INDEX IF NOT EXISTS "insurance_claims_tenant_id_idx"
  ON "insurance_claims" ("tenant_id");
CREATE INDEX IF NOT EXISTS "insurance_claims_status_idx"
  ON "insurance_claims" ("tenant_id", "status");
CREATE INDEX IF NOT EXISTS "insurance_claims_incident_idx"
  ON "insurance_claims" ("incident_id")
  WHERE "incident_id" IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'insurance_claims_incident_id_incidents_id_fk') THEN
    ALTER TABLE "insurance_claims"
      ADD CONSTRAINT "insurance_claims_incident_id_incidents_id_fk"
      FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE SET NULL;
  END IF;
END $$;

-- ── 4. Per-tenant coverage limit ──
-- server/routers/insuranceClaims.ts hard-codes policyLimit: 1_000_000 and
-- computes remainingCoverage from it. A coverage ceiling is a property of each
-- tenant's policy, not a constant of the platform: a different contract or a
-- second tenant would silently inherit the wrong ceiling. It is stored here so
-- it can change without a code change.
CREATE TABLE IF NOT EXISTS "insurance_policies" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY NOT NULL,
  "tenant_id" varchar(64) NOT NULL,
  "policy_ref" varchar(100) NOT NULL,
  "policy_type" varchar(48) DEFAULT 'carrier_liability' NOT NULL,
  "insurer_name" varchar(150),
  "coverage_limit" numeric(14, 2) NOT NULL,
  "per_shipment_limit" numeric(14, 2),
  "deductible" numeric(12, 2),
  "currency" varchar(3) DEFAULT 'SAR' NOT NULL,
  "effective_from" timestamp NOT NULL,
  "effective_to" timestamp,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "insurance_policies_tenant_ref_unique"
    UNIQUE ("tenant_id", "policy_ref"),
  CONSTRAINT "insurance_policies_type_check"
    CHECK ("policy_type" IN ('carrier_liability', 'open_cargo', 'goods_in_transit',
                             'fleet', 'other')),
  CONSTRAINT "insurance_policies_limit_positive"
    CHECK ("coverage_limit" > 0)
);

CREATE INDEX IF NOT EXISTS "insurance_policies_tenant_id_idx"
  ON "insurance_policies" ("tenant_id");
CREATE INDEX IF NOT EXISTS "insurance_policies_active_idx"
  ON "insurance_policies" ("tenant_id", "effective_from" DESC)
  WHERE "is_active" = true;
