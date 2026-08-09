BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE role_assignments
  DROP CONSTRAINT role_assignments_role_check,
  ADD CONSTRAINT role_assignments_role_check CHECK (
    role IN (
      'platform_admin',
      'tenant_admin',
      'finance_manager',
      'branch_manager',
      'accountant',
      'approver',
      'auditor'
    )
  );

ALTER TABLE journal_entries
  DROP CONSTRAINT journal_entries_status_check,
  ADD CONSTRAINT journal_entries_status_check CHECK (
    status IN ('draft', 'submitted', 'approved', 'posted', 'rejected', 'reversed')
  ),
  DROP CONSTRAINT journal_entries_reversal_of_id_fkey,
  ADD CONSTRAINT journal_entries_reversal_of_id_fkey
    FOREIGN KEY (tenant_id, legal_entity_id, reversal_of_id)
    REFERENCES journal_entries(tenant_id, legal_entity_id, id),
  ADD CHECK (reversal_of_id IS DISTINCT FROM id);

CREATE UNIQUE INDEX journal_entries_one_posted_reversal
ON journal_entries (tenant_id, legal_entity_id, reversal_of_id)
WHERE reversal_of_id IS NOT NULL AND status = 'posted';

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_organizations ON organizations
  USING (id = app.current_tenant_id())
  WITH CHECK (id = app.current_tenant_id());

CREATE FUNCTION app.actor_has_role_scope(
  target_actor uuid,
  target_role text,
  target_tenant uuid,
  target_entity uuid,
  target_branch uuid
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    target_actor IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.users actor
      JOIN public.role_assignments assignment
        ON assignment.tenant_id = actor.tenant_id
        AND assignment.user_id = actor.id
      JOIN public.role_scopes scope
        ON scope.tenant_id = assignment.tenant_id
        AND scope.user_id = assignment.user_id
        AND scope.role = assignment.role
      WHERE actor.tenant_id = target_tenant
        AND actor.id = target_actor
        AND actor.status = 'active'
        AND assignment.role = target_role
        AND scope.legal_entity_id = target_entity
        AND (
          scope.scope_type = 'legal_entity'
          OR (
            target_branch IS NOT NULL
            AND scope.scope_type = 'branch'
            AND scope.branch_id = target_branch
          )
        )
    )
$$;

CREATE FUNCTION app.has_legal_entity_scope(
  target_tenant uuid,
  target_entity uuid
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    target_tenant = app.current_tenant_id()
    AND target_entity = app.current_legal_entity_id()
    AND EXISTS (
      SELECT 1
      FROM public.users actor
      JOIN public.role_scopes scope
        ON scope.tenant_id = actor.tenant_id
        AND scope.user_id = actor.id
      WHERE actor.tenant_id = target_tenant
        AND actor.id = app.current_actor_id()
        AND actor.status = 'active'
        AND scope.legal_entity_id = target_entity
    )
$$;

CREATE FUNCTION app.has_branch_scope(
  target_tenant uuid,
  target_entity uuid,
  target_branch uuid
) RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
  SELECT
    target_tenant = app.current_tenant_id()
    AND target_entity = app.current_legal_entity_id()
    AND EXISTS (
      SELECT 1
      FROM public.users actor
      JOIN public.role_scopes scope
        ON scope.tenant_id = actor.tenant_id
        AND scope.user_id = actor.id
      WHERE actor.tenant_id = target_tenant
        AND actor.id = app.current_actor_id()
        AND actor.status = 'active'
        AND scope.legal_entity_id = target_entity
        AND (
          scope.scope_type = 'legal_entity'
          OR (
            target_branch IS NOT NULL
            AND target_branch = app.current_branch_id()
            AND scope.scope_type = 'branch'
            AND scope.branch_id = target_branch
          )
        )
    )
$$;

ALTER TABLE accounting_periods
  ADD CONSTRAINT accounting_periods_no_overlap
    EXCLUDE USING gist (
      tenant_id WITH =,
      legal_entity_id WITH =,
      daterange(starts_on, ends_on, '[]') WITH &&
    );

ALTER TABLE journal_evidence_links ADD COLUMN branch_id uuid;

UPDATE journal_evidence_links link
SET branch_id = entry.branch_id
FROM journal_entries entry
WHERE entry.tenant_id = link.tenant_id
  AND entry.legal_entity_id = link.legal_entity_id
  AND entry.id = link.entry_id;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM journal_evidence_links link
    JOIN financial_evidence evidence
      ON evidence.tenant_id = link.tenant_id
      AND evidence.legal_entity_id = link.legal_entity_id
      AND evidence.id = link.evidence_id
    WHERE evidence.branch_id IS DISTINCT FROM link.branch_id
  ) THEN
    RAISE EXCEPTION
      'existing journal evidence has a branch mismatch; repair it in a reviewed data migration'
      USING ERRCODE = '23514';
  END IF;
END $$;

ALTER TABLE journal_evidence_links
  ADD FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id);

ALTER TABLE audit_log
  ADD CONSTRAINT audit_log_actor_fkey
    FOREIGN KEY (tenant_id, actor_id) REFERENCES users(tenant_id, id);

CREATE FUNCTION app.assert_journal_evidence_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entry_branch uuid;
DECLARE entry_source_type text;
DECLARE entry_source_reference text;
DECLARE evidence_branch uuid;
DECLARE evidence_source_reference text;
BEGIN
  SELECT branch_id, source_type, source_reference
    INTO entry_branch, entry_source_type, entry_source_reference
  FROM journal_entries
  WHERE tenant_id = NEW.tenant_id
    AND legal_entity_id = NEW.legal_entity_id
    AND id = NEW.entry_id;

  SELECT branch_id, source_reference
    INTO evidence_branch, evidence_source_reference
  FROM financial_evidence
  WHERE tenant_id = NEW.tenant_id
    AND legal_entity_id = NEW.legal_entity_id
    AND id = NEW.evidence_id;

  IF entry_branch IS DISTINCT FROM NEW.branch_id
    OR evidence_branch IS DISTINCT FROM NEW.branch_id
  THEN
    RAISE EXCEPTION 'journal evidence scope must match the journal branch';
  END IF;

  IF NEW.relationship = 'source'
    AND entry_source_type = 'document'
    AND evidence_source_reference IS DISTINCT FROM entry_source_reference
  THEN
    RAISE EXCEPTION 'source evidence reference must match the journal source reference';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER assert_journal_evidence_scope
BEFORE INSERT OR UPDATE ON journal_evidence_links
FOR EACH ROW EXECUTE FUNCTION app.assert_journal_evidence_scope();

CREATE FUNCTION app.assert_valid_reversal(
  target_tenant uuid,
  target_entity uuid,
  target_entry uuid,
  target_original uuid,
  target_branch uuid
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE original_branch uuid;
DECLARE original_status text;
BEGIN
  SELECT branch_id, status
    INTO original_branch, original_status
  FROM journal_entries
  WHERE tenant_id = target_tenant
    AND legal_entity_id = target_entity
    AND id = target_original;

  IF original_status IS DISTINCT FROM 'posted' THEN
    RAISE EXCEPTION 'reversal must reference a posted journal entry';
  END IF;
  IF original_branch IS DISTINCT FROM target_branch THEN
    RAISE EXCEPTION 'reversal branch must match the original journal branch';
  END IF;

  IF EXISTS (
    WITH actual AS (
      SELECT
        account_id,
        currency,
        branch_id,
        cost_center_id,
        sum(debit_minor) AS debit_minor,
        sum(credit_minor) AS credit_minor
      FROM journal_lines
      WHERE tenant_id = target_tenant
        AND legal_entity_id = target_entity
        AND entry_id = target_entry
      GROUP BY account_id, currency, branch_id, cost_center_id
    ),
    expected AS (
      SELECT
        account_id,
        currency,
        branch_id,
        cost_center_id,
        sum(credit_minor) AS debit_minor,
        sum(debit_minor) AS credit_minor
      FROM journal_lines
      WHERE tenant_id = target_tenant
        AND legal_entity_id = target_entity
        AND entry_id = target_original
      GROUP BY account_id, currency, branch_id, cost_center_id
    )
    SELECT 1
    FROM (
      (SELECT * FROM actual EXCEPT SELECT * FROM expected)
      UNION ALL
      (SELECT * FROM expected EXCEPT SELECT * FROM actual)
    ) difference
  ) THEN
    RAISE EXCEPTION 'reversal lines must exactly invert the original journal entry';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app.prevent_self_approval() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
DECLARE entry_initiator uuid;
DECLARE entry_status text;
DECLARE entry_entity uuid;
DECLARE entry_branch uuid;
DECLARE required_role text;
BEGIN
  IF app.current_actor_id() IS NULL OR NEW.actor_id IS DISTINCT FROM app.current_actor_id() THEN
    RAISE EXCEPTION 'approval actor must match the authenticated database actor';
  END IF;

  SELECT initiator_id, status, legal_entity_id, branch_id
    INTO entry_initiator, entry_status, entry_entity, entry_branch
  FROM public.journal_entries
  WHERE tenant_id = NEW.tenant_id AND id = NEW.entry_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'approval journal entry does not exist'; END IF;
  IF entry_entity IS DISTINCT FROM NEW.legal_entity_id
    OR entry_branch IS DISTINCT FROM NEW.branch_id
  THEN
    RAISE EXCEPTION 'approval scope must match the journal entry';
  END IF;

  IF NEW.action = 'submit' THEN
    required_role := 'accountant';
    IF entry_status <> 'draft' OR entry_initiator IS DISTINCT FROM NEW.actor_id THEN
      RAISE EXCEPTION 'only the journal initiator may submit a draft entry';
    END IF;
  ELSE
    required_role := 'approver';
    IF entry_status <> 'submitted' THEN
      RAISE EXCEPTION 'approval or rejection requires a submitted journal entry';
    END IF;
    IF entry_initiator = NEW.actor_id THEN
      RAISE EXCEPTION 'self approval is prohibited';
    END IF;
  END IF;

  IF NOT app.actor_has_role_scope(
    NEW.actor_id,
    required_role,
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.branch_id
  ) THEN
    RAISE EXCEPTION 'approval actor lacks the required role and financial scope';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION app.validate_posting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE period_status text;
DECLARE period_start date;
DECLARE period_end date;
BEGIN
  IF NEW.status = 'posted' AND OLD.status <> 'posted' THEN
    SELECT status, starts_on, ends_on
      INTO period_status, period_start, period_end
    FROM accounting_periods
    WHERE id = NEW.period_id
      AND tenant_id = NEW.tenant_id
      AND legal_entity_id = NEW.legal_entity_id;
    IF period_status IS DISTINCT FROM 'open'
    THEN RAISE EXCEPTION 'accounting period is closed'; END IF;
    IF NEW.occurred_on NOT BETWEEN period_start AND period_end
    THEN RAISE EXCEPTION 'journal date is outside its accounting period'; END IF;
    PERFORM app.assert_entry_balanced(NEW.tenant_id, NEW.id);
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION app.validate_journal_lifecycle() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE period_status text;
DECLARE period_start date;
DECLARE period_end date;
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status = 'submitted')
      OR (OLD.status = 'submitted' AND NEW.status IN ('approved', 'rejected'))
      OR (OLD.status = 'approved' AND NEW.status IN ('posted', 'rejected'))
      OR (OLD.status = 'posted' AND NEW.status = 'reversed')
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

  IF NEW.status = 'submitted' AND OLD.status <> 'submitted' THEN
    SELECT status, starts_on, ends_on
      INTO period_status, period_start, period_end
    FROM accounting_periods
    WHERE tenant_id = NEW.tenant_id
      AND legal_entity_id = NEW.legal_entity_id
      AND id = NEW.period_id;

    IF period_status IS DISTINCT FROM 'open' THEN
      RAISE EXCEPTION 'accounting period is closed';
    END IF;
    IF NEW.occurred_on NOT BETWEEN period_start AND period_end THEN
      RAISE EXCEPTION 'journal date is outside its accounting period';
    END IF;

    PERFORM app.assert_entry_balanced(NEW.tenant_id, NEW.id);

    IF NOT EXISTS (
      SELECT 1
      FROM approval_actions
      WHERE tenant_id = NEW.tenant_id
        AND legal_entity_id = NEW.legal_entity_id
        AND entry_id = NEW.id
        AND branch_id IS NOT DISTINCT FROM NEW.branch_id
        AND action = 'submit'
        AND actor_id = NEW.initiator_id
        AND actor_id = app.current_actor_id()
    ) THEN
      RAISE EXCEPTION 'submitted journal requires an authenticated initiator action';
    END IF;

    IF NEW.reversal_of_id IS NOT NULL THEN
      PERFORM app.assert_valid_reversal(
        NEW.tenant_id,
        NEW.legal_entity_id,
        NEW.id,
        NEW.reversal_of_id,
        NEW.branch_id
      );
    END IF;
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
        AND link.branch_id IS NOT DISTINCT FROM NEW.branch_id
        AND link.relationship = 'source'
        AND evidence.branch_id IS NOT DISTINCT FROM NEW.branch_id
        AND evidence.source_reference = NEW.source_reference
        AND evidence.extraction_status = 'verified'
    )
  THEN
    RAISE EXCEPTION 'document journal requires verified source evidence';
  END IF;

  IF NEW.status = 'approved' AND OLD.status <> 'approved' AND NOT EXISTS (
    SELECT 1
    FROM approval_actions
    WHERE tenant_id = NEW.tenant_id
      AND legal_entity_id = NEW.legal_entity_id
      AND entry_id = NEW.id
      AND branch_id IS NOT DISTINCT FROM NEW.branch_id
      AND action = 'approve'
      AND actor_id <> NEW.initiator_id
      AND actor_id = app.current_actor_id()
  ) THEN
    RAISE EXCEPTION 'approved journal requires an independent approval action';
  END IF;

  IF NEW.status = 'rejected' AND OLD.status <> 'rejected' AND NOT EXISTS (
    SELECT 1
    FROM approval_actions
    WHERE tenant_id = NEW.tenant_id
      AND legal_entity_id = NEW.legal_entity_id
      AND entry_id = NEW.id
      AND branch_id IS NOT DISTINCT FROM NEW.branch_id
      AND action = 'reject'
      AND actor_id = app.current_actor_id()
      AND actor_id <> NEW.initiator_id
  ) THEN
    RAISE EXCEPTION 'rejected journal requires an authenticated rejection action';
  END IF;

  IF NEW.status = 'posted'
    AND OLD.status <> 'posted'
    AND NOT app.actor_has_role_scope(
      app.current_actor_id(),
      'finance_manager',
      NEW.tenant_id,
      NEW.legal_entity_id,
      NEW.branch_id
    )
  THEN
    RAISE EXCEPTION 'posting actor lacks the finance manager role and scope';
  END IF;

  IF NEW.status = 'reversed' AND OLD.status = 'posted' AND NOT EXISTS (
    SELECT 1
    FROM journal_entries reversal
    WHERE reversal.tenant_id = NEW.tenant_id
      AND reversal.legal_entity_id = NEW.legal_entity_id
      AND reversal.reversal_of_id = NEW.id
      AND reversal.status = 'posted'
  ) THEN
    RAISE EXCEPTION 'posted journal can be marked reversed only by a posted reversal';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION app.protect_posted_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'journal entries cannot be deleted';
  END IF;
  IF OLD.status = 'posted'
    AND NEW.status = 'reversed'
    AND ROW(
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
      NEW.reversal_of_id,
      NEW.posted_at
    ) IS NOT DISTINCT FROM ROW(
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
      OLD.reversal_of_id,
      OLD.posted_at
    )
  THEN
    RETURN NEW;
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

CREATE OR REPLACE FUNCTION app.protect_posted_evidence_link() RETURNS trigger LANGUAGE plpgsql AS $$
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

CREATE TRIGGER approval_actions_append_only
BEFORE UPDATE OR DELETE ON approval_actions
FOR EACH ROW EXECUTE FUNCTION app.deny_mutation();

CREATE FUNCTION app.mark_original_reversed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'posted'
    AND OLD.status <> 'posted'
    AND NEW.reversal_of_id IS NOT NULL
  THEN
    UPDATE journal_entries
    SET status = 'reversed'
    WHERE tenant_id = NEW.tenant_id
      AND legal_entity_id = NEW.legal_entity_id
      AND id = NEW.reversal_of_id
      AND status = 'posted';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'posted reversal could not mark its original journal entry';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER mark_original_reversed
AFTER UPDATE OF status ON journal_entries
FOR EACH ROW EXECUTE FUNCTION app.mark_original_reversed();

CREATE OR REPLACE FUNCTION app.prepare_audit_record() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
DECLARE prior_hash text;
DECLARE prior_sequence bigint;
BEGIN
  IF app.current_actor_id() IS NULL OR NEW.actor_id IS DISTINCT FROM app.current_actor_id() THEN
    RAISE EXCEPTION 'audit actor must match the authenticated database actor';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.users actor
    WHERE actor.tenant_id = NEW.tenant_id
      AND actor.id = NEW.actor_id
      AND actor.status = 'active'
  ) THEN
    RAISE EXCEPTION 'audit actor must be an active tenant user';
  END IF;
  IF NOT app.has_branch_scope(NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id) THEN
    RAISE EXCEPTION 'audit actor lacks the required financial scope';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(NEW.tenant_id::text || NEW.legal_entity_id::text, 0)
  );
  SELECT hash, sequence INTO prior_hash, prior_sequence
  FROM public.audit_log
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

DROP POLICY tenant_isolation_users ON users;
DROP POLICY tenant_isolation_roles ON role_assignments;
DROP POLICY tenant_isolation_role_scopes ON role_scopes;

CREATE POLICY tenant_users_read_self ON users
  FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND id = app.current_actor_id()
  );
CREATE POLICY tenant_roles_read_self ON role_assignments
  FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND user_id = app.current_actor_id()
  );
CREATE POLICY tenant_role_scopes_read_self ON role_scopes
  FOR SELECT
  USING (
    tenant_id = app.current_tenant_id()
    AND legal_entity_id = app.current_legal_entity_id()
    AND user_id = app.current_actor_id()
    AND (
      branch_id IS NULL
      OR branch_id = app.current_branch_id()
    )
  );

DROP POLICY tenant_isolation_legal_entities ON legal_entities;
DROP POLICY tenant_isolation_branches ON branches;
DROP POLICY tenant_isolation_cost_centers ON cost_centers;
DROP POLICY tenant_isolation_financial_evidence ON financial_evidence;
DROP POLICY tenant_isolation_journal_evidence_links ON journal_evidence_links;
DROP POLICY tenant_entity_isolation_periods ON accounting_periods;
DROP POLICY tenant_entity_isolation_accounts ON accounts;
DROP POLICY tenant_entity_isolation_entries ON journal_entries;
DROP POLICY tenant_entity_isolation_lines ON journal_lines;
DROP POLICY tenant_entity_isolation_approvals ON approval_actions;
DROP POLICY tenant_entity_isolation_audit ON audit_log;

CREATE POLICY tenant_isolation_legal_entities ON legal_entities
  USING (app.has_legal_entity_scope(tenant_id, id))
  WITH CHECK (app.has_legal_entity_scope(tenant_id, id));
CREATE POLICY tenant_isolation_branches ON branches
  USING (app.has_branch_scope(tenant_id, legal_entity_id, id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, id));
CREATE POLICY tenant_isolation_cost_centers ON cost_centers
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));
CREATE POLICY tenant_isolation_financial_evidence ON financial_evidence
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));
CREATE POLICY tenant_isolation_journal_evidence_links ON journal_evidence_links
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));
CREATE POLICY tenant_entity_isolation_periods ON accounting_periods
  USING (app.has_legal_entity_scope(tenant_id, legal_entity_id))
  WITH CHECK (app.has_legal_entity_scope(tenant_id, legal_entity_id));
CREATE POLICY tenant_entity_isolation_accounts ON accounts
  USING (app.has_legal_entity_scope(tenant_id, legal_entity_id))
  WITH CHECK (app.has_legal_entity_scope(tenant_id, legal_entity_id));
CREATE POLICY tenant_entity_isolation_entries ON journal_entries
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));
CREATE POLICY tenant_entity_isolation_lines ON journal_lines
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));
CREATE POLICY tenant_entity_isolation_approvals ON approval_actions
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));
CREATE POLICY tenant_entity_isolation_audit ON audit_log
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));

COMMIT;
