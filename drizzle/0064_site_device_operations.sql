BEGIN;
-- Canonical Site identity is branches.id; organization identity remains tenants.id.
ALTER TABLE branches ADD COLUMN IF NOT EXISTS operating_profile jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS branches_tenant_id_unique ON branches(tenant_id,id);
CREATE TABLE IF NOT EXISTS tenant_devices (
 id uuid PRIMARY KEY, tenant_id varchar(64) NOT NULL REFERENCES tenants(id),
 branch_id integer NOT NULL, name varchar(160) NOT NULL,
 device_type varchar(32) NOT NULL CHECK (device_type IN ('DVR','NVR','IP_CAMERA','ANALOG_CAMERA','SENSOR','BARCODE_SCANNER','COMPUTER','PRINTER','POS','IOT','GATE','ACCESS_CONTROL')),
 manufacturer varchar(100), model varchar(100), channel integer CHECK (channel BETWEEN 1 AND 256),
 connection_method varchar(32) NOT NULL DEFAULT 'UNCONFIGURED'
  CHECK (connection_method IN ('UNCONFIGURED','EDGE','ONVIF','RTSP','ISAPI','USB','NETWORK')),
 last_seen_at timestamptz, verified_status varchar(16) NOT NULL DEFAULT 'UNKNOWN'
  CHECK (verified_status IN ('UNKNOWN','ONLINE','OFFLINE')),
 archived_at timestamptz, created_by integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id), FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id)
);
CREATE INDEX IF NOT EXISTS tenant_devices_site_idx ON tenant_devices(tenant_id,branch_id) WHERE archived_at IS NULL;
ALTER TABLE smart_capture_sessions ADD COLUMN IF NOT EXISTS branch_id integer;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='smart_capture_branch_tenant_fk') THEN
  ALTER TABLE smart_capture_sessions ADD CONSTRAINT smart_capture_branch_tenant_fk
   FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id);
 END IF;
END $$;

ALTER TABLE employees ADD COLUMN IF NOT EXISTS branch_id integer;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS shift_label varchar(100);
ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS branch_id integer;
ALTER TABLE inventory_movements ADD COLUMN IF NOT EXISTS user_id integer;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='employees_site_tenant_fk') THEN
  ALTER TABLE employees ADD CONSTRAINT employees_site_tenant_fk FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inventory_movement_site_tenant_fk') THEN
  ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movement_site_tenant_fk FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id);
 END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='warehouses_site_tenant_fk') THEN
  ALTER TABLE warehouses ADD CONSTRAINT warehouses_site_tenant_fk FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inventory_items_site_tenant_fk') THEN
  ALTER TABLE inventory_items ADD CONSTRAINT inventory_items_site_tenant_fk FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id);
 END IF;
END $$;
COMMIT;
