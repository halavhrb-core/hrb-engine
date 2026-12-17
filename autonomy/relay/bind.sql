BEGIN;
SELECT set_config('hrb.relay_sender',:'sender',true),set_config('hrb.relay_receiver',:'receiver',true),set_config('hrb.relay_tenant',:'tenant',true);
DO $$
DECLARE
 s text := current_setting('hrb.relay_sender');
 r text := current_setting('hrb.relay_receiver');
 t text := current_setting('hrb.relay_tenant');
 k text;
BEGIN
 IF t IN ('1','default') OR t !~ '^[A-Za-z0-9_.:-]{1,150}$' OR s=r OR
 (SELECT count(*) FROM pg_roles WHERE rolname IN (s,r) AND rolcanlogin AND NOT
 (rolcreaterole OR rolsuper OR rolbypassrls OR rolreplication OR rolcreatedb OR rolinherit))<>2
 THEN RAISE EXCEPTION 'Two dedicated restricted login roles required'; END IF;
 FOREACH k IN ARRAY ARRAY[s,r] LOOP
  IF EXISTS(SELECT 1 FROM pg_auth_members WHERE member=k::regrole) OR
    EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='hrb_relay' AND k::name=ANY(roles))
   THEN RAISE EXCEPTION 'Role already bound'; END IF;
 END LOOP;
 EXECUTE format('CREATE POLICY %I ON hrb_relay.events TO %I USING (tenant=%L) WITH CHECK (tenant=%L)', 's_'||md5(s),s,t,t);
 EXECUTE format('CREATE POLICY %I ON hrb_relay.acknowledgments FOR SELECT TO %I USING (tenant=%L)', 'a_'||md5(s),s,t);
 EXECUTE format('CREATE POLICY %I ON hrb_relay.acknowledgments TO %I USING (tenant=%L) WITH CHECK (tenant=%L)', 'r_'||md5(r),r,t,t);
END $$;
GRANT USAGE ON SCHEMA hrb_relay TO :"sender", :"receiver";
GRANT SELECT,INSERT(tenant,event_id,agent,execution_id,build,digest),UPDATE(attempts,lease_until,delivered_at) ON hrb_relay.events TO :"sender";
GRANT SELECT ON hrb_relay.acknowledgments TO :"sender";
GRANT SELECT, INSERT(tenant,event_id,digest) ON hrb_relay.acknowledgments TO :"receiver";
COMMIT;
