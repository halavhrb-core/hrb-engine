BEGIN;

ALTER TABLE tenant_devices
  ADD COLUMN IF NOT EXISTS zone_id uuid,
  ADD COLUMN IF NOT EXISTS supplier_name varchar(160),
  ADD COLUMN IF NOT EXISTS capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS capability_source varchar(16) NOT NULL DEFAULT 'DECLARED',
  ADD COLUMN IF NOT EXISTS protocol_status varchar(16) NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS protocol_verified_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenant_devices_capabilities_array_ck'
      AND conrelid = 'tenant_devices'::regclass
  ) THEN
    ALTER TABLE tenant_devices
      ADD CONSTRAINT tenant_devices_capabilities_array_ck
      CHECK (jsonb_typeof(capabilities) = 'array');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenant_devices_capability_source_ck'
      AND conrelid = 'tenant_devices'::regclass
  ) THEN
    ALTER TABLE tenant_devices
      ADD CONSTRAINT tenant_devices_capability_source_ck
      CHECK (capability_source IN ('DECLARED','PROBED'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenant_devices_protocol_status_ck'
      AND conrelid = 'tenant_devices'::regclass
  ) THEN
    ALTER TABLE tenant_devices
      ADD CONSTRAINT tenant_devices_protocol_status_ck
      CHECK (protocol_status IN ('UNVERIFIED','VERIFIED','FAILED'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenant_devices_protocol_time_ck'
      AND conrelid = 'tenant_devices'::regclass
  ) THEN
    ALTER TABLE tenant_devices
      ADD CONSTRAINT tenant_devices_protocol_time_ck
      CHECK (
        (protocol_status = 'VERIFIED' AND protocol_verified_at IS NOT NULL)
        OR (protocol_status <> 'VERIFIED' AND protocol_verified_at IS NULL)
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tenant_devices_zone_tenant_fk'
      AND conrelid = 'tenant_devices'::regclass
  ) THEN
    ALTER TABLE tenant_devices
      ADD CONSTRAINT tenant_devices_zone_tenant_fk
      FOREIGN KEY (tenant_id, zone_id)
      REFERENCES smart_capture_zones(tenant_id, zone_id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION enforce_tenant_device_zone_scope()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.zone_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM smart_capture_zones z
    JOIN smart_capture_sessions s
      ON s.tenant_id = z.tenant_id
     AND s.session_id = z.session_id
    WHERE z.tenant_id = NEW.tenant_id
      AND z.zone_id = NEW.zone_id
      AND s.branch_id = NEW.branch_id
  ) THEN
    RAISE EXCEPTION 'device zone must belong to the same tenant and site'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tenant_devices_zone_scope_trg ON tenant_devices;
CREATE TRIGGER tenant_devices_zone_scope_trg
BEFORE INSERT OR UPDATE OF tenant_id, branch_id, zone_id
ON tenant_devices
FOR EACH ROW
EXECUTE FUNCTION enforce_tenant_device_zone_scope();

CREATE INDEX IF NOT EXISTS tenant_devices_zone_idx
  ON tenant_devices(tenant_id, branch_id, zone_id)
  WHERE archived_at IS NULL;

COMMIT;
