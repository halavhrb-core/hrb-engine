-- Additive. No seeded personnel, no changes to compensation, no payroll actions.
BEGIN;
-- A single employee id is unique, but a composite key also enforces tenant scope.
CREATE UNIQUE INDEX IF NOT EXISTS hr_case_employee_identity_uq ON employees (tenant_id, id);
CREATE TABLE IF NOT EXISTS hr_case_files (
  id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('recruitment','performance','training')),
  title varchar(160) NOT NULL CHECK (length(btrim(title)) >= 2),
  scheduled_on date NOT NULL,
  employee_id integer,
  candidate_ref varchar(64),
  phase text NOT NULL DEFAULT 'open' CHECK (phase IN ('open','started','completed','cancelled')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  note varchar(500),
  score smallint CHECK (score BETWEEN 1 AND 5),
  minutes integer CHECK (minutes BETWEEN 1 AND 60000),
  recommendation text CHECK (recommendation IN ('shortlist','decline')),
  created_by integer NOT NULL,
  updated_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hr_cases_request_uq UNIQUE (tenant_id, request_id),
  CONSTRAINT hr_cases_employee_scope_fk FOREIGN KEY (tenant_id, employee_id)
    REFERENCES employees(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT hr_cases_employee_id_ck CHECK ((employee_id IS NULL) = (kind = 'recruitment')),
  CONSTRAINT hr_cases_candidate_ref_ck CHECK ((candidate_ref IS NOT NULL) = (kind = 'recruitment')),
  CONSTRAINT hr_cases_note_ck CHECK ((note IS NOT NULL) = (phase IN ('completed','cancelled'))),
  CONSTRAINT hr_cases_score_ck CHECK ((score IS NOT NULL) = (phase = 'completed' AND kind = 'performance')),
  CONSTRAINT hr_cases_minutes_ck CHECK ((minutes IS NOT NULL) = (phase = 'completed' AND kind = 'training')),
  CONSTRAINT hr_cases_recommendation_ck CHECK ((recommendation IS NOT NULL) = (phase = 'completed' AND kind = 'recruitment'))
);
CREATE INDEX IF NOT EXISTS hr_cases_by_page ON hr_case_files (tenant_id, kind, scheduled_on DESC, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS hr_cases_by_employee ON hr_case_files
  (tenant_id,kind,employee_id,lower(title),scheduled_on)
  WHERE employee_id IS NOT NULL AND phase <> 'cancelled';
CREATE UNIQUE INDEX IF NOT EXISTS hr_cases_by_candidate ON hr_case_files
  (tenant_id,lower(candidate_ref),lower(title),scheduled_on)
  WHERE candidate_ref IS NOT NULL AND phase <> 'cancelled';
COMMIT;
