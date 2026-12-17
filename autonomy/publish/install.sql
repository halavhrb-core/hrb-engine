BEGIN;
CREATE SCHEMA IF NOT EXISTS hrb_publish;
REVOKE ALL ON SCHEMA hrb_publish FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hrb_publish.jobs (
 tenant text NOT NULL, id text NOT NULL, author text NOT NULL, channel text NOT NULL CHECK(channel IN ('work','email','post','site')),
 destination text NOT NULL, body text NOT NULL, digest text NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','queued','failed','cancelled','sent')),
 reviewer text, approved timestamptz, attempts integer NOT NULL DEFAULT 0,
 error text, created timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(tenant,id)
);
CREATE TABLE IF NOT EXISTS hrb_publish.contacts (
 tenant text NOT NULL, recipient text NOT NULL, channel text NOT NULL, enabled boolean NOT NULL,
 modified timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(tenant,recipient,channel)
);
CREATE TABLE IF NOT EXISTS hrb_publish.deliveries (
 tenant text NOT NULL, id text NOT NULL, delivery_id uuid NOT NULL, version bigint GENERATED ALWAYS AS IDENTITY,
 content text NOT NULL, issued timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant,id), UNIQUE(delivery_id), FOREIGN KEY(tenant,id) REFERENCES hrb_publish.jobs(tenant,id)
);
CREATE TABLE IF NOT EXISTS hrb_publish.sites (
 tenant text NOT NULL, slug text NOT NULL, id text NOT NULL,
 PRIMARY KEY(tenant,slug), FOREIGN KEY(tenant,id) REFERENCES hrb_publish.deliveries(tenant,id)
);
CREATE TABLE IF NOT EXISTS hrb_publish.history (
 tenant text NOT NULL, id text NOT NULL, actor text NOT NULL, event text NOT NULL, detail text,
 at timestamptz NOT NULL DEFAULT clock_timestamp(), FOREIGN KEY(tenant,id) REFERENCES hrb_publish.jobs(tenant,id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['jobs','contacts','deliveries','sites','history'] LOOP
  EXECUTE format('ALTER TABLE hrb_publish.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE hrb_publish.%I FORCE ROW LEVEL SECURITY',t);
  IF NOT EXISTS(SELECT FROM pg_policy WHERE polname='scope' AND polrelid=('hrb_publish.'||t)::regclass) THEN
   EXECUTE format('CREATE POLICY scope ON hrb_publish.%I USING (tenant=current_setting(''hrb.local_tenant'',true)) WITH CHECK(tenant=current_setting(''hrb.local_tenant'',true))',t);
  END IF;
 END LOOP;
END $$;
COMMIT;
