-- Run as schema owner with psql -v worker=<dedicated login> -v tenant=<one tenant>.
-- Each install is for one login only. No credential creation or public grants.
BEGIN;
SELECT set_config('hrb.bind_worker', :'worker', true), set_config('hrb.bind_tenant', :'tenant', true);
DO $$
DECLARE
 w text := current_setting('hrb.bind_worker');
 t text := current_setting('hrb.bind_tenant');
 rel text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=w AND rolcanlogin AND NOT
  (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
  OR w=current_user OR t IN ('1','default') OR t !~ '^[a-zA-Z0-9_.:-]{1,150}$'
 THEN RAISE EXCEPTION 'Dedicated worker and tenant required'; END IF;
 FOREACH rel IN ARRAY ARRAY['requests','approved','daily'] LOOP
  EXECUTE format('CREATE POLICY %I ON hrb_local.%I AS RESTRICTIVE TO %I USING (tenant=%L) WITH CHECK (tenant=%L)',
   'scope_' || substr(md5(w),1,24),rel,w,t,t);
 END LOOP;
END $$;
GRANT USAGE ON SCHEMA hrb_local,hrb_n8n_guard TO :"worker";
GRANT EXECUTE ON FUNCTION hrb_n8n_guard.admit(jsonb) TO :"worker";
GRANT SELECT,INSERT ON hrb_local.requests,hrb_local.daily TO :"worker";
GRANT UPDATE(state,result,error_class,attempts) ON hrb_local.requests TO :"worker";
-- FOR SHARE needs UPDATE on one column. RLS pins tenant to this login.
GRANT SELECT,UPDATE(tenant) ON hrb_local.approved TO :"worker";
COMMIT;
