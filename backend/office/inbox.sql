-- Separate Office-only request queue. This never triggers an external action.
BEGIN;
CREATE SCHEMA IF NOT EXISTS hrb_office;
CREATE TABLE IF NOT EXISTS hrb_office.inbox (
  tenant_id varchar(64) NOT NULL,
  id uuid NOT NULL,
  customer_id varchar(256) NOT NULL,
  service varchar(128) NOT NULL,
  prep char(3) NOT NULL CHECK (prep ~ '^[01]{3}$'),
  state text NOT NULL CHECK (state IN ('sent','reviewing','needs_info','instructions','closed','cancelled','unavailable')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  modified_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id)
);
CREATE INDEX IF NOT EXISTS hrb_office_by_customer ON hrb_office.inbox
  (tenant_id, customer_id, modified_at DESC, id);
CREATE TABLE IF NOT EXISTS hrb_office.history (
  tenant_id varchar(64) NOT NULL,
  id uuid NOT NULL,
  revision integer NOT NULL,
  actor_id varchar(256) NOT NULL,
  state text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,id,revision),
  FOREIGN KEY (tenant_id,id) REFERENCES hrb_office.inbox (tenant_id,id)
);
REVOKE ALL ON SCHEMA hrb_office FROM PUBLIC;
REVOKE ALL ON hrb_office.inbox, hrb_office.history FROM PUBLIC;
ALTER TABLE hrb_office.inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE hrb_office.inbox FORCE ROW LEVEL SECURITY;
ALTER TABLE hrb_office.history ENABLE ROW LEVEL SECURITY;
ALTER TABLE hrb_office.history FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='hrb_office' AND tablename='inbox' AND policyname='office_request_scope') THEN
    CREATE POLICY office_request_scope ON hrb_office.inbox
    USING (
      tenant_id = current_setting('hrb_office.tenant',true)
      AND (customer_id = current_setting('hrb_office.actor',true)
        OR current_setting('hrb_office.staff',true) = 'yes')
    );
  END IF;
  IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='hrb_office' AND tablename='history' AND policyname='office_history_scope') THEN
    CREATE POLICY office_history_scope ON hrb_office.history
    USING (
      tenant_id = current_setting('hrb_office.tenant',true)
      AND EXISTS (SELECT 1 FROM hrb_office.inbox AS i
        WHERE i.tenant_id = history.tenant_id AND i.id = history.id)
    )
    WITH CHECK (tenant_id = current_setting('hrb_office.tenant',true)
      AND actor_id = current_setting('hrb_office.actor',true)
      AND EXISTS (SELECT 1 FROM hrb_office.inbox AS i WHERE i.tenant_id=history.tenant_id AND i.id=history.id));
  END IF;
END $$;
COMMIT;
