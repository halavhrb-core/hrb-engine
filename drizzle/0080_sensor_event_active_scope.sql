BEGIN;

CREATE OR REPLACE FUNCTION enforce_sensor_event_device_scope()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM tenant_devices AS device
    JOIN tenants AS tenant
      ON tenant.id = device.tenant_id
     AND tenant.is_active = true
    JOIN branches AS branch
      ON branch.id = device.branch_id
     AND branch.tenant_id = device.tenant_id
     AND branch.is_active = true
    WHERE device.tenant_id = NEW.tenant_id
      AND device.id = NEW.device_id
      AND device.branch_id = NEW.branch_id
      AND device.archived_at IS NULL
      AND (NEW.zone_id IS NULL OR device.zone_id = NEW.zone_id)
  ) THEN
    RAISE EXCEPTION 'sensor event device, tenant and site must be active and share one scope'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
