-- Reconcile the legacy five-column incidents table before migration 0012.
--
-- Fresh databases do not have incidents yet, so this migration is a no-op there and
-- 0012 creates the complete table. Existing HRB databases may have an older incidents
-- table with id, incident_id, severity, description and created_at only. This upgrade
-- preserves those rows, adds the tenant-aware operational columns, and refuses to guess
-- ownership when more than one tenant exists.

DO $$
DECLARE
  unassigned_rows bigint;
  tenant_count bigint;
  only_tenant varchar(64);
BEGIN
  IF to_regclass('public.incidents') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "tenant_id" varchar(64);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "incident_number" varchar(50);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "incident_type" varchar(32);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "trip_id" integer;
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "shipment_id" integer;
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "vehicle_id" integer;
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "driver_id" integer;
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "occurred_at" timestamp;
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "reported_at" timestamp;
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "resolved_at" timestamp;
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "location_description" varchar(255);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "latitude" numeric(10, 7);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "longitude" numeric(10, 7);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "estimated_loss" numeric(12, 2);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "reported_by" varchar(64);
  ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "updated_at" timestamp;

  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'incidents'
       AND column_name = 'incident_id'
  ) THEN
    EXECUTE $sql$
      UPDATE "incidents"
         SET "incident_number" = COALESCE(
           NULLIF("incident_number", ''),
           NULLIF("incident_id"::text, ''),
           'LEGACY-' || "id"::text
         )
    $sql$;
  ELSE
    UPDATE "incidents"
       SET "incident_number" = COALESCE(
         NULLIF("incident_number", ''),
         'LEGACY-' || "id"::text
       );
  END IF;

  UPDATE "incidents"
     SET "incident_type" = CASE
           WHEN "incident_type" IN ('accident', 'damage', 'loss', 'theft', 'delay',
                                    'breakdown', 'weather', 'other')
             THEN "incident_type"
           ELSE 'other'
         END,
         "severity" = CASE
           WHEN "severity" IN ('low', 'medium', 'high', 'critical')
             THEN "severity"
           ELSE 'medium'
         END,
         "occurred_at" = COALESCE("occurred_at", "created_at", now()),
         "reported_at" = COALESCE("reported_at", "created_at", now()),
         "created_at" = COALESCE("created_at", now()),
         "updated_at" = COALESCE("updated_at", "created_at", now());

  SELECT count(*)
    INTO unassigned_rows
    FROM "incidents"
   WHERE "tenant_id" IS NULL OR btrim("tenant_id") = '';

  IF unassigned_rows > 0 THEN
    SELECT count(*), min("id"::text)
      INTO tenant_count, only_tenant
      FROM "tenants";

    IF tenant_count = 1 THEN
      UPDATE "incidents"
         SET "tenant_id" = only_tenant
       WHERE "tenant_id" IS NULL OR btrim("tenant_id") = '';
    ELSE
      RAISE EXCEPTION
        'Cannot assign % legacy incident row(s): expected exactly one tenant, found %',
        unassigned_rows, tenant_count;
    END IF;
  END IF;

  ALTER TABLE "incidents" ALTER COLUMN "tenant_id" SET NOT NULL;
  ALTER TABLE "incidents" ALTER COLUMN "incident_number" SET NOT NULL;
  ALTER TABLE "incidents" ALTER COLUMN "incident_type" SET DEFAULT 'other';
  ALTER TABLE "incidents" ALTER COLUMN "incident_type" SET NOT NULL;
  ALTER TABLE "incidents" ALTER COLUMN "severity" SET DEFAULT 'medium';
  ALTER TABLE "incidents" ALTER COLUMN "severity" SET NOT NULL;
  ALTER TABLE "incidents" ALTER COLUMN "occurred_at" SET NOT NULL;
  ALTER TABLE "incidents" ALTER COLUMN "reported_at" SET DEFAULT now();
  ALTER TABLE "incidents" ALTER COLUMN "reported_at" SET NOT NULL;
  ALTER TABLE "incidents" ALTER COLUMN "created_at" SET DEFAULT now();
  ALTER TABLE "incidents" ALTER COLUMN "created_at" SET NOT NULL;
  ALTER TABLE "incidents" ALTER COLUMN "updated_at" SET DEFAULT now();
  ALTER TABLE "incidents" ALTER COLUMN "updated_at" SET NOT NULL;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.incidents'::regclass
       AND conname = 'incidents_tenant_number_unique'
  ) THEN
    ALTER TABLE "incidents"
      ADD CONSTRAINT "incidents_tenant_number_unique"
      UNIQUE ("tenant_id", "incident_number");
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.incidents'::regclass
       AND conname = 'incidents_type_check'
  ) THEN
    ALTER TABLE "incidents"
      ADD CONSTRAINT "incidents_type_check"
      CHECK ("incident_type" IN ('accident', 'damage', 'loss', 'theft', 'delay',
                                 'breakdown', 'weather', 'other'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.incidents'::regclass
       AND conname = 'incidents_severity_check'
  ) THEN
    ALTER TABLE "incidents"
      ADD CONSTRAINT "incidents_severity_check"
      CHECK ("severity" IN ('low', 'medium', 'high', 'critical'));
  END IF;
END $$;
