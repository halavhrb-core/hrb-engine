SELECT n.nspname, c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname in ('public','hrb_test_provision') ORDER BY 1,2,3;
SELECT table_schema,table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema IN ('public','hrb_test_provision') ORDER BY table_schema,table_name,column_name;
SELECT conrelid::regclass,conname,contype,convalidated FROM pg_constraint WHERE connamespace IN ('public'::regnamespace,'hrb_test_provision'::regnamespace) ORDER BY conrelid::regclass::text,conname;
SELECT format(
    'SELECT %L, count(*), md5(coalesce(string_agg(md5(row_to_json(t)::text), %L ORDER BY md5(row_to_json(t)::text)), %L)) FROM %I.%I AS t;',
    schemaname||'.'||tablename, '', '', schemaname,tablename)
FROM pg_tables WHERE schemaname IN ('public','hrb_test_provision') ORDER BY schemaname,tablename
\gexec
