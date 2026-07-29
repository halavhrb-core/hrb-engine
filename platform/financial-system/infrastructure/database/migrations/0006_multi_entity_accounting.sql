BEGIN;

CREATE FUNCTION app.current_legal_entity_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.legal_entity_id', true), '')::uuid
$$;

CREATE FUNCTION app.current_branch_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.branch_id', true), '')::uuid
$$;

CREATE TABLE legal_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  code text NOT NULL,
  legal_name text NOT NULL,
  base_currency char(3) NOT NULL CHECK (base_currency ~ '^[A-Z]{3}$'),
  status text NOT NULL CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);

CREATE TABLE branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, legal_entity_id, code),
  UNIQUE (tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id)
);

CREATE TABLE cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  parent_id uuid,
  code text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, legal_entity_id, code),
  UNIQUE (tenant_id, legal_entity_id, branch_id, id),
  UNIQUE (tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, parent_id)
    REFERENCES cost_centers(tenant_id, legal_entity_id, id),
  CHECK (parent_id IS DISTINCT FROM id)
);

CREATE TABLE role_scopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  user_id uuid NOT NULL,
  role text NOT NULL,
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  scope_type text NOT NULL CHECK (scope_type IN ('legal_entity', 'branch')),
  UNIQUE (tenant_id, user_id, role, legal_entity_id, branch_id),
  FOREIGN KEY (tenant_id, user_id, role)
    REFERENCES role_assignments(tenant_id, user_id, role),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  CHECK (
    (scope_type = 'legal_entity' AND branch_id IS NULL)
    OR
    (scope_type = 'branch' AND branch_id IS NOT NULL)
  )
);

ALTER TABLE accounting_periods
  ADD COLUMN legal_entity_id uuid NOT NULL,
  DROP CONSTRAINT accounting_periods_tenant_id_starts_on_ends_on_key,
  ADD FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  ADD UNIQUE (tenant_id, legal_entity_id, starts_on, ends_on),
  ADD UNIQUE (tenant_id, legal_entity_id, id);

ALTER TABLE accounts
  ADD COLUMN legal_entity_id uuid NOT NULL,
  ADD COLUMN parent_account_id uuid,
  ADD COLUMN is_contra boolean NOT NULL DEFAULT false,
  ADD COLUMN normal_balance text NOT NULL
    CHECK (normal_balance IN ('debit', 'credit')),
  ADD COLUMN posting_allowed boolean NOT NULL DEFAULT true,
  DROP CONSTRAINT accounts_tenant_id_code_key,
  ADD FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  ADD UNIQUE (tenant_id, legal_entity_id, code),
  ADD UNIQUE (tenant_id, legal_entity_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, parent_account_id)
    REFERENCES accounts(tenant_id, legal_entity_id, id),
  ADD CHECK (
    (
      kind IN ('asset', 'expense')
      AND is_contra = false
      AND normal_balance = 'debit'
    )
    OR
    (
      kind IN ('asset', 'expense')
      AND is_contra = true
      AND normal_balance = 'credit'
    )
    OR
    (
      kind IN ('liability', 'equity', 'revenue')
      AND is_contra = false
      AND normal_balance = 'credit'
    )
    OR
    (
      kind IN ('liability', 'equity', 'revenue')
      AND is_contra = true
      AND normal_balance = 'debit'
    )
  ),
  ADD CHECK (parent_account_id IS DISTINCT FROM id);

ALTER TABLE journal_entries
  DROP CONSTRAINT journal_entries_status_check,
  ADD COLUMN legal_entity_id uuid NOT NULL,
  ADD COLUMN branch_id uuid,
  ADD COLUMN recorded_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN source_type text NOT NULL
    CHECK (source_type IN ('document', 'manual', 'adjustment')),
  ADD COLUMN source_reference text,
  ADD COLUMN source_reason text,
  ADD COLUMN correlation_id uuid,
  ADD FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, period_id)
    REFERENCES accounting_periods(tenant_id, legal_entity_id, id),
  ADD UNIQUE (tenant_id, legal_entity_id, id),
  ADD CHECK (
    status IN ('draft', 'submitted', 'approved', 'posted', 'rejected', 'reversed')
  ),
  ADD CHECK (reversal_of_id IS DISTINCT FROM id),
  ADD CHECK (
    (source_type = 'document' AND NULLIF(btrim(source_reference), '') IS NOT NULL)
    OR
    (
      source_type IN ('manual', 'adjustment')
      AND NULLIF(btrim(source_reason), '') IS NOT NULL
    )
  );

ALTER TABLE journal_entries
  DROP CONSTRAINT journal_entries_reversal_of_id_fkey,
  ADD FOREIGN KEY (tenant_id, legal_entity_id, reversal_of_id)
    REFERENCES journal_entries(tenant_id, legal_entity_id, id);

CREATE UNIQUE INDEX journal_entries_one_posted_reversal
ON journal_entries (tenant_id, legal_entity_id, reversal_of_id)
WHERE reversal_of_id IS NOT NULL AND status = 'posted';

ALTER TABLE journal_lines
  ADD COLUMN legal_entity_id uuid NOT NULL,
  ADD COLUMN branch_id uuid,
  ADD COLUMN cost_center_id uuid,
  ADD FOREIGN KEY (tenant_id, legal_entity_id, entry_id)
    REFERENCES journal_entries(tenant_id, legal_entity_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, account_id)
    REFERENCES accounts(tenant_id, legal_entity_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, cost_center_id)
    REFERENCES cost_centers(tenant_id, legal_entity_id, id),
  ADD CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE approval_actions
  ADD COLUMN legal_entity_id uuid NOT NULL,
  ADD COLUMN branch_id uuid,
  ADD FOREIGN KEY (tenant_id, legal_entity_id, entry_id)
    REFERENCES journal_entries(tenant_id, legal_entity_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id);

ALTER TABLE audit_log
  ADD COLUMN legal_entity_id uuid NOT NULL,
  ADD COLUMN branch_id uuid,
  ADD FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  ADD FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  DROP CONSTRAINT audit_log_tenant_id_sequence_key,
  ADD UNIQUE (tenant_id, legal_entity_id, sequence);

CREATE TABLE financial_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  document_type text NOT NULL CHECK (
    document_type IN (
      'invoice',
      'receipt',
      'contract',
      'purchase_order',
      'service_request',
      'delivery_proof',
      'bank_statement',
      'attachment'
    )
  ),
  source_reference text NOT NULL,
  storage_key text NOT NULL,
  content_sha256 char(64) NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  version integer NOT NULL CHECK (version > 0),
  supersedes_id uuid,
  effective_on date,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  extraction_status text NOT NULL CHECK (
    extraction_status IN ('stored', 'extracted', 'needs_review', 'verified', 'rejected')
  ),
  extraction_confidence numeric(5,4) CHECK (
    extraction_confidence IS NULL
    OR extraction_confidence BETWEEN 0 AND 1
  ),
  UNIQUE (tenant_id, legal_entity_id, source_reference, version),
  UNIQUE (tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, supersedes_id)
    REFERENCES financial_evidence(tenant_id, legal_entity_id, id),
  CHECK (supersedes_id IS DISTINCT FROM id)
);

CREATE TABLE journal_evidence_links (
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  evidence_id uuid NOT NULL,
  relationship text NOT NULL CHECK (relationship IN ('source', 'support', 'approval')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, entry_id, evidence_id, relationship),
  FOREIGN KEY (tenant_id, legal_entity_id, entry_id)
    REFERENCES journal_entries(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, evidence_id)
    REFERENCES financial_evidence(tenant_id, legal_entity_id, id)
);

CREATE FUNCTION app.assert_journal_line_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entry_branch uuid;
DECLARE entry_entity uuid;
DECLARE center_branch uuid;
BEGIN
  SELECT legal_entity_id, branch_id INTO entry_entity, entry_branch
  FROM journal_entries
  WHERE tenant_id = NEW.tenant_id AND id = NEW.entry_id;

  IF entry_entity IS DISTINCT FROM NEW.legal_entity_id
    OR entry_branch IS DISTINCT FROM NEW.branch_id
  THEN
    RAISE EXCEPTION 'journal line scope must match its entry';
  END IF;
  IF NEW.cost_center_id IS NOT NULL THEN
    SELECT branch_id INTO center_branch
    FROM cost_centers
    WHERE tenant_id = NEW.tenant_id
      AND legal_entity_id = NEW.legal_entity_id
      AND id = NEW.cost_center_id;
    IF center_branch IS DISTINCT FROM NEW.branch_id THEN
      RAISE EXCEPTION 'cost center scope must match the journal branch';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER assert_journal_line_scope
BEFORE INSERT OR UPDATE ON journal_lines
FOR EACH ROW EXECUTE FUNCTION app.assert_journal_line_scope();

CREATE OR REPLACE FUNCTION app.assert_entry_balanced(
  target_tenant uuid,
  target_entry uuid
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF (
    SELECT count(*)
    FROM journal_lines
    WHERE tenant_id = target_tenant AND entry_id = target_entry
  ) < 2 THEN
    RAISE EXCEPTION 'journal entry requires at least two lines';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM journal_lines
    WHERE tenant_id = target_tenant AND entry_id = target_entry
    GROUP BY currency
    HAVING sum(debit_minor) <> sum(credit_minor)
  ) THEN
    RAISE EXCEPTION 'journal entry is not balanced';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM journal_lines line
    JOIN accounts account
      ON account.tenant_id = line.tenant_id
      AND account.legal_entity_id = line.legal_entity_id
      AND account.id = line.account_id
    WHERE line.tenant_id = target_tenant
      AND line.entry_id = target_entry
      AND (account.active = false OR account.posting_allowed = false)
  ) THEN
    RAISE EXCEPTION 'journal line uses an inactive or non-postable account';
  END IF;
END $$;

CREATE FUNCTION app.validate_journal_lifecycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status = 'submitted')
      OR (OLD.status = 'submitted' AND NEW.status IN ('approved', 'rejected'))
      OR (OLD.status = 'approved' AND NEW.status IN ('posted', 'rejected'))
    ) THEN
      RAISE EXCEPTION 'invalid journal lifecycle transition';
    END IF;
  END IF;

  IF OLD.status <> 'draft' AND ROW(
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.branch_id,
    NEW.period_id,
    NEW.occurred_on,
    NEW.description,
    NEW.initiator_id,
    NEW.recorded_at,
    NEW.source_type,
    NEW.source_reference,
    NEW.source_reason,
    NEW.correlation_id,
    NEW.reversal_of_id
  ) IS DISTINCT FROM ROW(
    OLD.tenant_id,
    OLD.legal_entity_id,
    OLD.branch_id,
    OLD.period_id,
    OLD.occurred_on,
    OLD.description,
    OLD.initiator_id,
    OLD.recorded_at,
    OLD.source_type,
    OLD.source_reference,
    OLD.source_reason,
    OLD.correlation_id,
    OLD.reversal_of_id
  ) THEN
    RAISE EXCEPTION 'submitted journal content is immutable';
  END IF;

  IF NEW.status = 'submitted'
    AND OLD.status <> 'submitted'
    AND NEW.reversal_of_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM journal_entries original
      WHERE original.tenant_id = NEW.tenant_id
        AND original.legal_entity_id = NEW.legal_entity_id
        AND original.id = NEW.reversal_of_id
        AND original.status = 'posted'
    )
  THEN
    RAISE EXCEPTION 'reversal must reference a posted journal entry';
  END IF;

  IF NEW.status = 'submitted'
    AND OLD.status <> 'submitted'
    AND NEW.source_type = 'document'
    AND NOT EXISTS (
      SELECT 1
      FROM journal_evidence_links link
      JOIN financial_evidence evidence
        ON evidence.tenant_id = link.tenant_id
        AND evidence.legal_entity_id = link.legal_entity_id
        AND evidence.id = link.evidence_id
      WHERE link.tenant_id = NEW.tenant_id
        AND link.legal_entity_id = NEW.legal_entity_id
        AND link.entry_id = NEW.id
        AND link.relationship = 'source'
        AND evidence.extraction_status = 'verified'
    )
  THEN
    RAISE EXCEPTION 'document journal requires verified source evidence';
  END IF;

  IF NEW.status = 'approved' AND OLD.status <> 'approved' AND NOT EXISTS (
    SELECT 1
    FROM approval_actions
    WHERE tenant_id = NEW.tenant_id
      AND entry_id = NEW.id
      AND action = 'approve'
      AND actor_id <> NEW.initiator_id
  ) THEN
    RAISE EXCEPTION 'approved journal requires an independent approval action';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER validate_journal_lifecycle
BEFORE UPDATE ON journal_entries
FOR EACH ROW EXECUTE FUNCTION app.validate_journal_lifecycle();

CREATE OR REPLACE FUNCTION app.protect_posted_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'journal entries cannot be deleted';
  END IF;
  IF OLD.status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'posted journal entries are immutable';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION app.protect_posted_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_entry_status text;
DECLARE target_entry_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status INTO source_entry_status
    FROM journal_entries
    WHERE id = OLD.entry_id AND tenant_id = OLD.tenant_id;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status INTO target_entry_status
    FROM journal_entries
    WHERE id = NEW.entry_id AND tenant_id = NEW.tenant_id;
  END IF;
  IF source_entry_status IN ('submitted', 'approved', 'posted', 'rejected', 'reversed')
    OR target_entry_status IN ('submitted', 'approved', 'posted', 'rejected', 'reversed')
  THEN
    RAISE EXCEPTION 'non-draft journal lines are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION app.protect_financial_evidence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'financial evidence cannot be deleted';
  END IF;
  IF OLD.extraction_status = 'verified' THEN
    RAISE EXCEPTION 'verified financial evidence is immutable; create a new version';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER protect_financial_evidence
BEFORE UPDATE OR DELETE ON financial_evidence
FOR EACH ROW EXECUTE FUNCTION app.protect_financial_evidence();

CREATE FUNCTION app.protect_posted_evidence_link() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_entry_status text;
DECLARE target_entry_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status INTO source_entry_status
    FROM journal_entries
    WHERE tenant_id = OLD.tenant_id AND id = OLD.entry_id;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status INTO target_entry_status
    FROM journal_entries
    WHERE tenant_id = NEW.tenant_id AND id = NEW.entry_id;
  END IF;
  IF (source_entry_status IS NOT NULL AND source_entry_status <> 'draft')
    OR (target_entry_status IS NOT NULL AND target_entry_status <> 'draft')
  THEN
    RAISE EXCEPTION 'submitted or posted journal evidence links are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER protect_posted_evidence_link
BEFORE INSERT OR UPDATE OR DELETE ON journal_evidence_links
FOR EACH ROW EXECUTE FUNCTION app.protect_posted_evidence_link();

CREATE TRIGGER approval_actions_append_only
BEFORE UPDATE OR DELETE ON approval_actions
FOR EACH ROW EXECUTE FUNCTION app.deny_mutation();

CREATE UNIQUE INDEX role_scopes_entity_unique
ON role_scopes (tenant_id, user_id, role, legal_entity_id)
WHERE branch_id IS NULL;

CREATE UNIQUE INDEX role_scopes_branch_unique
ON role_scopes (tenant_id, user_id, role, legal_entity_id, branch_id)
WHERE branch_id IS NOT NULL;

CREATE OR REPLACE FUNCTION app.prepare_audit_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prior_hash text;
DECLARE prior_sequence bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.tenant_id::text || NEW.legal_entity_id::text, 0)
  );
  SELECT hash, sequence INTO prior_hash, prior_sequence
  FROM audit_log
  WHERE tenant_id = NEW.tenant_id
    AND legal_entity_id = NEW.legal_entity_id
  ORDER BY sequence DESC
  LIMIT 1
  FOR UPDATE;
  NEW.sequence := COALESCE(prior_sequence, 0) + 1;
  NEW.previous_hash := COALESCE(prior_hash, 'GENESIS');
  NEW.hash := encode(digest(
    NEW.tenant_id::text
    || NEW.legal_entity_id::text
    || COALESCE(NEW.branch_id::text, '')
    || NEW.sequence::text
    || NEW.actor_id::text
    || NEW.action
    || NEW.resource_type
    || NEW.resource_id::text
    || NEW.occurred_at::text
    || NEW.details::text
    || NEW.previous_hash,
    'sha256'
  ), 'hex');
  RETURN NEW;
END $$;

ALTER TABLE legal_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE legal_entities FORCE ROW LEVEL SECURITY;
ALTER TABLE branches FORCE ROW LEVEL SECURITY;
ALTER TABLE cost_centers FORCE ROW LEVEL SECURITY;
ALTER TABLE role_scopes FORCE ROW LEVEL SECURITY;
ALTER TABLE financial_evidence FORCE ROW LEVEL SECURITY;
ALTER TABLE journal_evidence_links FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_legal_entities ON legal_entities
  USING (
    tenant_id = app.current_tenant_id()
    AND id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_isolation_branches ON branches
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_isolation_cost_centers ON cost_centers
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_isolation_role_scopes ON role_scopes
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_isolation_financial_evidence ON financial_evidence
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_isolation_journal_evidence_links ON journal_evidence_links
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );

DROP POLICY tenant_isolation_periods ON accounting_periods;
DROP POLICY tenant_isolation_accounts ON accounts;
DROP POLICY tenant_isolation_entries ON journal_entries;
DROP POLICY tenant_isolation_lines ON journal_lines;
DROP POLICY tenant_isolation_approvals ON approval_actions;
DROP POLICY tenant_isolation_audit ON audit_log;

CREATE POLICY tenant_entity_isolation_periods ON accounting_periods
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_entity_isolation_accounts ON accounts
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_entity_isolation_entries ON journal_entries
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_entity_isolation_lines ON journal_lines
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_entity_isolation_approvals ON approval_actions
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );
CREATE POLICY tenant_entity_isolation_audit ON audit_log
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  )
  WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
  );

COMMIT;
