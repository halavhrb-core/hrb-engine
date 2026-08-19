-- HRB operational hardening: tenant-safe HR + append-only audit evidence.
-- PostgreSQL only; additive/idempotent; no DROP/DELETE/backfill of legacy rows.
--
-- The append-only guard is also repeated by 0029 for lexical migration runners.
-- It is intentionally present here as well because the canonical production
-- migration gate for this release was originally capped at 0028; this keeps the
-- safety property present even before every runner advances to 0029.

BEGIN;

ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS employee_no varchar(64);
ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS name_en varchar(120);
ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS national_id varchar(32);
ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS job_title varchar(120);
ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS department varchar(120);
ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS hire_date date;
ALTER TABLE IF EXISTS employees ADD COLUMN IF NOT EXISTS email varchar(320);

CREATE UNIQUE INDEX IF NOT EXISTS employees_tenant_employee_no_uq
  ON employees (tenant_id, employee_no)
  WHERE tenant_id IS NOT NULL AND employee_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS employees_tenant_status_idx
  ON employees (tenant_id, status);
CREATE INDEX IF NOT EXISTS employees_tenant_department_idx
  ON employees (tenant_id, department);

CREATE INDEX IF NOT EXISTS leave_requests_tenant_status_idx
  ON leave_requests (tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS leave_requests_tenant_employee_idx
  ON leave_requests (tenant_id, employee_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS attendance_records_tenant_employee_date_uq
  ON attendance_records (tenant_id, employee_id, date);
CREATE INDEX IF NOT EXISTS attendance_records_tenant_date_idx
  ON attendance_records (tenant_id, date);

CREATE OR REPLACE FUNCTION hrb_reject_audit_trail_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_trail is append-only; % is not permitted', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'audit_trail_append_only_guard'
      AND tgrelid = 'audit_trail'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER audit_trail_append_only_guard
      BEFORE UPDATE OR DELETE ON audit_trail
      FOR EACH ROW
      EXECUTE FUNCTION hrb_reject_audit_trail_mutation();
  END IF;
END;
$$;

COMMIT;
