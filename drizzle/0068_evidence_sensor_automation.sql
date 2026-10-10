-- Extend the existing trust ledger and task kernel; no parallel ledger/database.
BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS trust_ledger_tenant_entry_uq
  ON trust_ledger_entries(tenant_id,entry_id);
CREATE UNIQUE INDEX IF NOT EXISTS capability_tasks_tenant_task_uq
  ON capability_tasks(tenant_id,task_id);

CREATE TABLE IF NOT EXISTS hrb_sensor_policies (
 tenant_id varchar(64) NOT NULL REFERENCES tenants(id),
 device_id uuid NOT NULL, asset_ref varchar(128) NOT NULL,
 metric varchar(24) NOT NULL CHECK(metric IN ('temp_c','rh_pct','co2_ppm','weight_kg')),
 live_seconds integer NOT NULL CHECK(live_seconds BETWEEN 1 AND 86400),
 unknown_seconds integer NOT NULL CHECK(unknown_seconds BETWEEN live_seconds AND 604800),
 max_gap_seconds integer NOT NULL CHECK(max_gap_seconds BETWEEN 1 AND live_seconds),
 breach_seconds integer NOT NULL CHECK(breach_seconds BETWEEN 1 AND 86400),
 upper_limit double precision, lower_limit double precision,
 enabled boolean NOT NULL DEFAULT true,
 created_by integer NOT NULL REFERENCES users(id),
 PRIMARY KEY(tenant_id,device_id,metric),
 FOREIGN KEY(tenant_id,device_id) REFERENCES tenant_devices(tenant_id,id),
 CHECK(lower_limit IS NULL OR upper_limit IS NULL OR lower_limit < upper_limit),
 CHECK(upper_limit IS NULL OR upper_limit NOT IN ('NaN'::float8,'Infinity'::float8,'-Infinity'::float8)),
 CHECK(lower_limit IS NULL OR lower_limit NOT IN ('NaN'::float8,'Infinity'::float8,'-Infinity'::float8))
);
CREATE TABLE IF NOT EXISTS hrb_sensor_readings (
 reading_id uuid PRIMARY KEY, tenant_id varchar(64) NOT NULL,
 device_id uuid NOT NULL, metric varchar(24) NOT NULL,
 external_event_id varchar(128) NOT NULL, asset_ref varchar(128) NOT NULL,
 observed_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 value double precision NOT NULL CHECK(value NOT IN ('NaN'::float8,'Infinity'::float8,'-Infinity'::float8)),
 battery_pct real CHECK(battery_pct BETWEEN 0 AND 100),
 proof_entry_id uuid NOT NULL, payload_sha256 char(64) NOT NULL,
 UNIQUE(tenant_id,reading_id), UNIQUE(tenant_id,device_id,metric,external_event_id),
 FOREIGN KEY(tenant_id,device_id,metric) REFERENCES hrb_sensor_policies(tenant_id,device_id,metric),
 FOREIGN KEY(tenant_id,proof_entry_id) REFERENCES trust_ledger_entries(tenant_id,entry_id)
);
CREATE INDEX IF NOT EXISTS hrb_sensor_readings_latest_idx
 ON hrb_sensor_readings(tenant_id,device_id,metric,observed_at DESC);

CREATE TABLE IF NOT EXISTS hrb_evidence_jobs (
 job_id uuid PRIMARY KEY, tenant_id varchar(64) NOT NULL REFERENCES tenants(id),
 proof_entry_id uuid NOT NULL, event varchar(40) NOT NULL CHECK(event IN
 ('LOW_STOCK','DOCUMENT_EXPIRING','INVOICE_MISMATCH','CUSTOMER_ONBOARDING','SLA_BREACH','QR_SCANNED')),
 entity_ref varchar(128) NOT NULL, created_by integer NOT NULL REFERENCES users(id),
 state varchar(16) NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','COMPLETED')),
 task_id uuid, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count>=0),
 next_attempt_at timestamptz NOT NULL DEFAULT now(), last_failure_code varchar(64),
 UNIQUE(tenant_id,proof_entry_id,event),
 FOREIGN KEY(tenant_id,proof_entry_id) REFERENCES trust_ledger_entries(tenant_id,entry_id),
 FOREIGN KEY(tenant_id,task_id) REFERENCES capability_tasks(tenant_id,task_id),
 CHECK((state='PENDING' AND task_id IS NULL AND completed_at IS NULL)
 OR (state='COMPLETED' AND task_id IS NOT NULL AND completed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hrb_evidence_jobs_pending_idx
 ON hrb_evidence_jobs(created_at) WHERE state='PENDING';

CREATE TABLE IF NOT EXISTS hrb_sensor_breach_episodes (
 tenant_id varchar(64) NOT NULL, device_id uuid NOT NULL, metric varchar(24) NOT NULL,
 proof_entry_id uuid NOT NULL, opened_at timestamptz NOT NULL DEFAULT now(), recovered_at timestamptz,
 PRIMARY KEY(tenant_id,proof_entry_id),
 FOREIGN KEY(tenant_id,device_id,metric) REFERENCES hrb_sensor_policies(tenant_id,device_id,metric),
 FOREIGN KEY(tenant_id,proof_entry_id) REFERENCES trust_ledger_entries(tenant_id,entry_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS hrb_sensor_open_episode_uq
 ON hrb_sensor_breach_episodes(tenant_id,device_id,metric) WHERE recovered_at IS NULL;

CREATE OR REPLACE FUNCTION hrb_evidence_forbid_mutation() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'HRB_EVIDENCE_APPEND_ONLY'; END;
$$ LANGUAGE plpgsql;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='hrb_sensor_readings_immutable' AND tgrelid='hrb_sensor_readings'::regclass) THEN
  CREATE TRIGGER hrb_sensor_readings_immutable BEFORE UPDATE OR DELETE ON hrb_sensor_readings
   FOR EACH ROW EXECUTE FUNCTION hrb_evidence_forbid_mutation();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='hrb_sensor_readings_no_truncate' AND tgrelid='hrb_sensor_readings'::regclass) THEN
  CREATE TRIGGER hrb_sensor_readings_no_truncate BEFORE TRUNCATE ON hrb_sensor_readings
   FOR EACH STATEMENT EXECUTE FUNCTION hrb_evidence_forbid_mutation();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='trust_ledger_no_truncate' AND tgrelid='trust_ledger_entries'::regclass) THEN
  CREATE TRIGGER trust_ledger_no_truncate BEFORE TRUNCATE ON trust_ledger_entries
   FOR EACH STATEMENT EXECUTE FUNCTION hrb_evidence_forbid_mutation();
 END IF;
END $$;
COMMIT;
