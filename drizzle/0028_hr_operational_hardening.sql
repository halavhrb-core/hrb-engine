-- HRB HR operational hardening
-- PostgreSQL only; additive/idempotent; no DROP/DELETE/backfill of unclassified legacy rows.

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

COMMIT;
