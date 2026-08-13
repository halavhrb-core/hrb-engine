BEGIN;
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizations(id),
  subject text NOT NULL, status text NOT NULL CHECK (status IN ('invited','active','suspended')),
  UNIQUE (tenant_id, subject), UNIQUE (tenant_id, id)
);
CREATE TABLE role_assignments (
  tenant_id uuid NOT NULL REFERENCES organizations(id), user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('tenant_admin','accountant','approver','auditor')),
  PRIMARY KEY (tenant_id, user_id, role),
  FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id)
);
CREATE TABLE approval_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizations(id),
  entry_id uuid NOT NULL, actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('submit','approve','reject')),
  reason text, occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, entry_id) REFERENCES journal_entries(tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES users(tenant_id, id)
);
CREATE TABLE audit_log (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES organizations(id), sequence bigint NOT NULL,
  actor_id uuid NOT NULL, action text NOT NULL, resource_type text NOT NULL,
  resource_id uuid NOT NULL, occurred_at timestamptz NOT NULL, details jsonb NOT NULL DEFAULT '{}'::jsonb,
  previous_hash text NOT NULL,
  hash text NOT NULL,
  UNIQUE (tenant_id, sequence)
);
ALTER TABLE journal_entries
  ADD FOREIGN KEY (tenant_id, initiator_id) REFERENCES users(tenant_id, id);
CREATE FUNCTION app.prevent_self_approval() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entry_initiator uuid;
BEGIN
  IF NEW.action = 'approve' THEN
    SELECT initiator_id INTO entry_initiator FROM journal_entries
      WHERE tenant_id = NEW.tenant_id AND id = NEW.entry_id;
    IF entry_initiator = NEW.actor_id THEN RAISE EXCEPTION 'self approval is prohibited'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER prevent_self_approval BEFORE INSERT ON approval_actions
FOR EACH ROW EXECUTE FUNCTION app.prevent_self_approval();
CREATE FUNCTION app.prepare_audit_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prior_hash text;
DECLARE prior_sequence bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text, 0));
  SELECT hash, sequence INTO prior_hash, prior_sequence FROM audit_log
    WHERE tenant_id = NEW.tenant_id ORDER BY sequence DESC LIMIT 1 FOR UPDATE;
  NEW.sequence := COALESCE(prior_sequence, 0) + 1;
  NEW.previous_hash := COALESCE(prior_hash, 'GENESIS');
  NEW.hash := encode(digest(NEW.tenant_id::text || NEW.sequence::text || NEW.actor_id::text ||
    NEW.action || NEW.resource_type || NEW.resource_id::text || NEW.occurred_at::text ||
    NEW.details::text || NEW.previous_hash, 'sha256'), 'hex');
  RETURN NEW;
END $$;
CREATE TRIGGER prepare_audit_record BEFORE INSERT ON audit_log
FOR EACH ROW EXECUTE FUNCTION app.prepare_audit_record();
COMMIT;
