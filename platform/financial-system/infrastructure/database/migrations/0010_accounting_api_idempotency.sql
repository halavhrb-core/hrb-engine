BEGIN;

CREATE FUNCTION app.authorize_journal_draft_insert() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
BEGIN
  IF NEW.status <> 'draft' THEN
    RAISE EXCEPTION 'new journal entries must start as drafts'
      USING ERRCODE = '23514';
  END IF;
  IF app.current_actor_id() IS NULL
    OR NEW.initiator_id IS DISTINCT FROM app.current_actor_id()
  THEN
    RAISE EXCEPTION 'journal initiator must match the authenticated database actor'
      USING ERRCODE = '42501';
  END IF;
  IF NOT app.actor_has_role_scope(
    app.current_actor_id(),
    'accountant',
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.branch_id
  ) THEN
    RAISE EXCEPTION 'journal initiator lacks the accountant role and financial scope'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER authorize_journal_draft_insert
BEFORE INSERT ON journal_entries
FOR EACH ROW EXECUTE FUNCTION app.authorize_journal_draft_insert();

CREATE TABLE accounting_command_receipts (
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid,
  idempotency_key text NOT NULL CHECK (
    length(idempotency_key) BETWEEN 16 AND 128
    AND idempotency_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]*$'
  ),
  request_hash char(64) NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  command_type text NOT NULL CHECK (
    command_type IN (
      'journal.create',
      'journal.submit',
      'journal.approve',
      'journal.reject',
      'journal.post'
    )
  ),
  actor_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  response_status integer NOT NULL CHECK (response_status BETWEEN 200 AND 299),
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, legal_entity_id, actor_id, idempotency_key),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, resource_id)
    REFERENCES journal_entries(tenant_id, legal_entity_id, id)
);

ALTER TABLE accounting_command_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_command_receipts FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_entity_isolation_accounting_command_receipts
ON accounting_command_receipts
USING (
  actor_id = app.current_actor_id()
  AND app.has_branch_scope(tenant_id, legal_entity_id, branch_id)
)
WITH CHECK (
  actor_id = app.current_actor_id()
  AND app.has_branch_scope(tenant_id, legal_entity_id, branch_id)
);

CREATE TRIGGER accounting_command_receipts_append_only
BEFORE UPDATE OR DELETE ON accounting_command_receipts
FOR EACH ROW EXECUTE FUNCTION app.deny_mutation();

COMMIT;
