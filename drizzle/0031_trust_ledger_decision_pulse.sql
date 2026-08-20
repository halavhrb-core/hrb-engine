-- HRB Trust Ledger + Decision Pulse
-- Additive only. No customer data is inserted by this migration.
-- Every mutable operational action is represented by a new trust entry; the
-- append-only trigger protects audit_trail separately in 0029.

BEGIN;

CREATE TABLE IF NOT EXISTS trust_ledger_entries (
  entry_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  chain_id uuid NOT NULL,
  sequence_no integer NOT NULL CHECK (sequence_no > 0),
  subject_type varchar(64) NOT NULL,
  subject_id varchar(128) NOT NULL,
  event_type varchar(96) NOT NULL,
  actor_kind varchar(32) NOT NULL CHECK (actor_kind IN ('USER','SYSTEM','AGENT','CONNECTOR')),
  actor_id varchar(128) NOT NULL,
  data_classification varchar(32) NOT NULL CHECK (data_classification IN ('INTERNAL_SANITIZED','CONFIDENTIAL','RESTRICTED')),
  source_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
  payload_sha256 varchar(64) NOT NULL,
  previous_entry_hash varchar(64),
  entry_hash varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, chain_id, sequence_no),
  UNIQUE (tenant_id, entry_hash)
);

CREATE INDEX IF NOT EXISTS trust_ledger_tenant_subject_idx
  ON trust_ledger_entries (tenant_id, subject_type, subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS trust_ledger_tenant_chain_idx
  ON trust_ledger_entries (tenant_id, chain_id, sequence_no);

CREATE TABLE IF NOT EXISTS decision_pulse_cases (
  decision_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  requested_by integer NOT NULL,
  domain varchar(64) NOT NULL,
  requested_agent_id varchar(80),
  request_summary varchar(1000) NOT NULL,
  request_sha256 varchar(64) NOT NULL,
  risk_tier varchar(16) NOT NULL CHECK (risk_tier IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status varchar(32) NOT NULL CHECK (status IN ('GATING','BLOCKED','AWAITING_OWNER','APPROVED','REJECTED','DISPATCHED','COMPLETED','CANCELLED')),
  evidence_snapshot_sha256 varchar(64),
  trust_chain_id uuid NOT NULL,
  owner_decision_reason varchar(1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  owner_decided_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS decision_pulse_tenant_status_idx
  ON decision_pulse_cases (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS decision_pulse_owner_idx
  ON decision_pulse_cases (tenant_id, requested_by, created_at DESC);

CREATE TABLE IF NOT EXISTS decision_pulse_gate_runs (
  gate_run_id uuid PRIMARY KEY,
  decision_id uuid NOT NULL REFERENCES decision_pulse_cases(decision_id) ON DELETE RESTRICT,
  tenant_id varchar(64) NOT NULL,
  gate_code varchar(32) NOT NULL CHECK (gate_code IN (
    'D1_SCOPE_AUTHORIZATION',
    'D2_EVIDENCE_FRESHNESS',
    'D3_DOMAIN_SPECIALIZATION',
    'D4_RISK_POLICY',
    'D5_INDEPENDENT_PROPOSAL_A',
    'D6_INDEPENDENT_PROPOSAL_B'
  )),
  stage_no smallint NOT NULL CHECK (stage_no BETWEEN 1 AND 6),
  isolation_group varchar(32) NOT NULL CHECK (isolation_group IN ('GATE_1','GATE_2','GATE_3','GATE_4','PROPOSAL_A','PROPOSAL_B')),
  evaluator_ref varchar(96) NOT NULL,
  input_snapshot_sha256 varchar(64) NOT NULL,
  source_evidence_sha256 varchar(64),
  outcome varchar(16) NOT NULL CHECK (outcome IN ('PASS','FAIL','BLOCKED','REFUSED')),
  reason_code varchar(96) NOT NULL,
  sealed_assessment jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_sha256 varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (decision_id, gate_code),
  UNIQUE (decision_id, stage_no)
);

CREATE INDEX IF NOT EXISTS decision_gate_tenant_decision_idx
  ON decision_pulse_gate_runs (tenant_id, decision_id, stage_no);

CREATE TABLE IF NOT EXISTS decision_pulse_proposals (
  proposal_id uuid PRIMARY KEY,
  decision_id uuid NOT NULL REFERENCES decision_pulse_cases(decision_id) ON DELETE RESTRICT,
  tenant_id varchar(64) NOT NULL,
  proposal_slot smallint NOT NULL CHECK (proposal_slot IN (1,2)),
  originating_gate varchar(32) NOT NULL CHECK (originating_gate IN ('D5_INDEPENDENT_PROPOSAL_A','D6_INDEPENDENT_PROPOSAL_B')),
  action_summary varchar(1000) NOT NULL,
  rationale_summary varchar(2000) NOT NULL,
  evidence_confidence smallint NOT NULL CHECK (evidence_confidence BETWEEN 0 AND 100),
  certainty_label varchar(24) NOT NULL CHECK (certainty_label IN ('INSUFFICIENT','LIMITED','SUPPORTED','STRONG')),
  required_owner_action varchar(48) NOT NULL CHECK (required_owner_action IN ('REJECT','REQUEST_EVIDENCE','APPROVE_READ_ONLY','APPROVE_EXECUTION')),
  prohibitions jsonb NOT NULL DEFAULT '[]'::jsonb,
  proposal_sha256 varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (decision_id, proposal_slot),
  UNIQUE (decision_id, originating_gate)
);

CREATE INDEX IF NOT EXISTS decision_proposals_tenant_decision_idx
  ON decision_pulse_proposals (tenant_id, decision_id, proposal_slot);

-- Trust Ledger must remain append-only. Correction means appending a corrective
-- event, never altering or deleting the original evidence.
CREATE OR REPLACE FUNCTION hrb_trust_ledger_append_only_guard()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'HRB_TRUST_LEDGER_APPEND_ONLY: UPDATE and DELETE are prohibited; append a corrective entry instead';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trust_ledger_entries_append_only_guard ON trust_ledger_entries;
CREATE TRIGGER trust_ledger_entries_append_only_guard
BEFORE UPDATE OR DELETE ON trust_ledger_entries
FOR EACH ROW EXECUTE FUNCTION hrb_trust_ledger_append_only_guard();

COMMIT;
