-- Local receipt relay. The operator binds separate non-owner logins per tenant.
-- Only opaque receipt fingerprints are carried, never the request, answer or secrets.
BEGIN;
CREATE SCHEMA hrb_relay;
REVOKE ALL ON SCHEMA hrb_relay FROM PUBLIC;
CREATE TABLE hrb_relay.events(
 tenant text NOT NULL, event_id text NOT NULL, digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 agent text NOT NULL, execution_id uuid NOT NULL, build text NOT NULL CHECK(build ~ '^[0-9a-f]{64}$'),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 lease_until timestamptz,
 delivered_at timestamptz, PRIMARY KEY(tenant,event_id), UNIQUE(tenant,execution_id),
 UNIQUE(tenant,event_id,digest)
);
CREATE TABLE hrb_relay.acknowledgments(
 tenant text NOT NULL, event_id text NOT NULL, digest text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant,event_id), FOREIGN KEY(tenant,event_id,digest) REFERENCES hrb_relay.events(tenant,event_id,digest)
);
ALTER TABLE hrb_relay.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE hrb_relay.events FORCE ROW LEVEL SECURITY;
ALTER TABLE hrb_relay.acknowledgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE hrb_relay.acknowledgments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hrb_relay FROM PUBLIC;
CREATE FUNCTION hrb_relay.check_ack() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
 IF OLD.delivered_at IS NOT NULL OR NEW.attempts < OLD.attempts OR NEW.attempts>OLD.attempts+1 THEN
  RAISE EXCEPTION 'RELAY_STATE_CONFLICT';
 END IF;
 IF NEW.delivered_at IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM hrb_relay.acknowledgments WHERE tenant=NEW.tenant AND event_id=NEW.event_id AND digest=NEW.digest
 ) THEN RAISE EXCEPTION 'ACK_REQUIRED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ensure_accepted BEFORE UPDATE ON hrb_relay.events FOR EACH ROW EXECUTE FUNCTION hrb_relay.check_ack();
COMMIT;
