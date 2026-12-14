-- 0072: tenant-scoped operational assets and an append-only movement log.
-- Additive. No production data is loaded by this migration.

BEGIN;

CREATE TABLE IF NOT EXISTS assets (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  asset_number varchar(64) NOT NULL,
  asset_type varchar(64) NOT NULL,
  plate varchar(40),
  status varchar(24) NOT NULL DEFAULT 'ACTIVE',
  location varchar(180) NOT NULL,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assets_status_ck CHECK (status IN ('ACTIVE', 'IDLE', 'MAINTENANCE', 'RETIRED')),
  CONSTRAINT assets_tenant_number_uq UNIQUE (tenant_id, asset_number),
  CONSTRAINT assets_tenant_id_uq UNIQUE (tenant_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS assets_tenant_plate_uq
  ON assets (tenant_id, plate)
  WHERE plate IS NOT NULL;

CREATE INDEX IF NOT EXISTS assets_tenant_status_idx
  ON assets (tenant_id, status, asset_number);

CREATE TABLE IF NOT EXISTS asset_movements (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  asset_id uuid NOT NULL,
  from_location varchar(180),
  to_location varchar(180) NOT NULL,
  from_status varchar(24),
  to_status varchar(24) NOT NULL,
  note varchar(400),
  recorded_by integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT asset_movements_asset_fk
    FOREIGN KEY (tenant_id, asset_id)
    REFERENCES assets (tenant_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS asset_movements_asset_idx
  ON asset_movements (tenant_id, asset_id, recorded_at);

CREATE OR REPLACE FUNCTION hrb_reject_asset_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'asset_movements is append-only; % is not permitted', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'asset_movements_append_only_guard'
      AND tgrelid = 'asset_movements'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER asset_movements_append_only_guard
      BEFORE UPDATE OR DELETE ON asset_movements
      FOR EACH ROW
      EXECUTE FUNCTION hrb_reject_asset_movement_mutation();
  END IF;
END;
$$;

COMMIT;
