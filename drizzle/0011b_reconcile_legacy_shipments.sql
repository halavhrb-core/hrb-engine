-- Reconcile the legacy shipment identifier with the canonical tracking number.
--
-- Early HRB databases used `shipment_id` as the required business identifier. The
-- canonical Drizzle schema uses `trackingnumber` and never writes `shipment_id`.
-- Keeping the legacy column NOT NULL therefore rejects every canonical insert. Preserve
-- all legacy values, backfill the canonical identifier, then make the superseded column
-- optional. The unique index on shipment_id remains, so historical identifiers stay
-- protected while new records no longer require two identifiers.

DO $$
BEGIN
  IF to_regclass('public.shipments') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE "shipments"
    ADD COLUMN IF NOT EXISTS "trackingnumber" varchar(30);

  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'shipments'
       AND column_name = 'shipment_id'
  ) THEN
    EXECUTE $sql$
      UPDATE "shipments"
         SET "trackingnumber" = COALESCE(
           NULLIF("trackingnumber", ''),
           NULLIF("shipment_id"::text, ''),
           'LEGACY-SHIPMENT-' || "id"::text
         )
    $sql$;

    ALTER TABLE "shipments"
      ALTER COLUMN "shipment_id" DROP NOT NULL;
  ELSE
    UPDATE "shipments"
       SET "trackingnumber" = COALESCE(
         NULLIF("trackingnumber", ''),
         'LEGACY-SHIPMENT-' || "id"::text
       );
  END IF;

  IF EXISTS (
    SELECT 1
      FROM "shipments"
     WHERE "trackingnumber" IS NULL OR btrim("trackingnumber") = ''
  ) THEN
    RAISE EXCEPTION 'Cannot reconcile shipments: canonical trackingnumber remains empty';
  END IF;

  ALTER TABLE "shipments"
    ALTER COLUMN "trackingnumber" SET NOT NULL;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename = 'shipments'
       AND indexname = 'shipments_trackingnumber_unique'
  ) THEN
    CREATE UNIQUE INDEX "shipments_trackingnumber_unique"
      ON "shipments" ("trackingnumber");
  END IF;
END $$;
