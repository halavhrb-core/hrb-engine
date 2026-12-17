-- Optional local index. Requires source registry (0006) plus pgvector.
-- Apply under a database migration role. Existing source rows remain unindexed.
BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;
-- Some 0006-only databases still have a global source_id uniqueness constraint.
-- Replace that single legacy key with the scoped identity in the same transaction.
CREATE UNIQUE INDEX IF NOT EXISTS source_registry_tenant_source_uq ON source_registry(tenant_id,source_id);
ALTER TABLE source_registry DROP CONSTRAINT IF EXISTS source_registry_source_id_key;

CREATE TABLE IF NOT EXISTS hrb_search_text (
 tenant_id varchar(64) NOT NULL, source_id varchar(128) NOT NULL, version integer NOT NULL,
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 body text NOT NULL CHECK (sha256=encode(sha256(convert_to(body,'UTF8')),'hex')),
 revision text NOT NULL, read_at bigint NOT NULL, authority text NOT NULL, model text NOT NULL,
 PRIMARY KEY(tenant_id,source_id,version)
);
CREATE TABLE IF NOT EXISTS hrb_search_passage (
 tenant_id varchar(64) NOT NULL, source_id varchar(128) NOT NULL, version integer NOT NULL,
 ordinal int NOT NULL, passage text NOT NULL, embedding vector(384) NOT NULL,
 PRIMARY KEY(tenant_id,source_id,version,ordinal),
 FOREIGN KEY(tenant_id,source_id,version) REFERENCES hrb_search_text
);
CREATE INDEX IF NOT EXISTS hrb_search_vector ON hrb_search_passage USING hnsw(embedding vector_cosine_ops);
ALTER TABLE hrb_search_text ENABLE ROW LEVEL SECURITY;
ALTER TABLE hrb_search_text FORCE ROW LEVEL SECURITY;
ALTER TABLE hrb_search_passage ENABLE ROW LEVEL SECURITY;
ALTER TABLE hrb_search_passage FORCE ROW LEVEL SECURITY;
DO $$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['hrb_search_text','hrb_search_passage'] LOOP
  IF NOT EXISTS(SELECT FROM pg_policy WHERE polname='active_tenant' AND polrelid=tab::regclass) THEN
   EXECUTE format('CREATE POLICY active_tenant ON %I USING (tenant_id=current_setting(''hrb.search_tenant'',true)) WITH CHECK (tenant_id=current_setting(''hrb.search_tenant'',true))',tab);
  END IF;
 END LOOP;
END $$;

-- Only called with the server-derived tenant, admin and pinned repository snapshot.
-- Existing pending/revoked versions cannot be silently re-approved by a reimport.
CREATE OR REPLACE FUNCTION hrb_search_import(t text, actor int, doc jsonb, approved_sha text, expiry bigint)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
 sid text:=doc->>'source'; d text:=doc->>'sha256'; txt text:=doc->>'body';
 now_ms bigint:=floor(extract(epoch FROM clock_timestamp())*1000);
 prior source_registry%ROWTYPE; ver int; gate text; place text;
BEGIN
 IF t IS NULL OR t IN ('','default','1') OR actor IS NULL OR actor<=0 OR
    sid IS DISTINCT FROM 'hrb-topic-'||(doc->>'topic') OR sid !~ '^hrb-topic-[a-z]+$'
    OR doc->>'authority' IS DISTINCT FROM 'HRB_REPOSITORY_ONLY'
    OR doc->>'model' IS DISTINCT FROM 'hrb-concepts-ar-en-1'
    OR d IS DISTINCT FROM approved_sha OR d IS DISTINCT FROM doc->>'revision'
    OR txt IS NULL OR length(txt)<=10 OR d IS DISTINCT FROM encode(sha256(convert_to(txt,'UTF8')),'hex')
    OR coalesce(jsonb_array_length(doc->'chunks'),0)=0 OR coalesce(jsonb_array_length(doc->'tags'),0)=0
    OR coalesce(doc->>'purpose','')='' OR NOT coalesce(doc->'tags' ? (doc->>'topic'),false)
 THEN RAISE EXCEPTION 'GATE_FAILURE' USING ERRCODE='22023'; END IF;
 IF expiry IS NULL OR expiry<=now_ms OR (doc->>'readAt') IS NULL OR
    NOT ((doc->>'readAt')::bigint BETWEEN now_ms-300000 AND now_ms+5000)
 THEN RAISE EXCEPTION 'STALE_SOURCE'; END IF;
 PERFORM set_config('hrb.search_tenant',t,true);
 PERFORM pg_advisory_xact_lock(hashtextextended('hrb-search:'||t,0));
 SELECT * INTO prior FROM source_registry WHERE tenant_id=t AND source_id=sid FOR UPDATE;
 IF FOUND THEN
  IF prior.status<>'VERIFIED' OR prior.classification<>'CANONICAL_REPOSITORY_SOURCE' THEN
   RAISE EXCEPTION 'UNAPPROVED_SOURCE_STATE';
  END IF;
  IF EXISTS(SELECT 1 FROM hrb_search_text x JOIN source_versions v USING(tenant_id,source_id,version)
       WHERE x.tenant_id=t AND x.source_id=sid AND x.version=prior.current_version AND x.sha256=d
        AND v.sha256=d AND v.status='VERIFIED' AND prior.expires_at>now_ms) THEN
   RETURN jsonb_build_object('verified',true,'version',prior.current_version,'replay',true,'sourceId',sid,'sha256',d);
  END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM source_versions v JOIN source_registry r USING(tenant_id,source_id)
     WHERE r.tenant_id=t AND r.source_id<>sid AND v.version=r.current_version AND v.sha256=d
       AND v.status='VERIFIED' AND r.status='VERIFIED' AND (r.expires_at IS NULL OR r.expires_at>now_ms))
 THEN RAISE EXCEPTION 'DUPLICATE_SOURCE'; END IF;
 ver:=coalesce(prior.current_version,0)+1;
 place:='postgres/verified/'||t||'/'||sid||'/v'||ver;
 INSERT INTO source_registry(source_id,tenant_id,owner_id,classification,purpose,tags,current_version,status,
             storage_path,mime_type,file_size_bytes,created_at,verified_at,expires_at)
 VALUES(sid,t,actor,'CANONICAL_REPOSITORY_SOURCE',doc->>'purpose',(doc->'tags')::text,ver,'VERIFIED',
        place,'application/x-ndjson',octet_length(txt),now_ms,now_ms,expiry)
 ON CONFLICT(tenant_id,source_id) DO UPDATE SET current_version=excluded.current_version,
   purpose=excluded.purpose,tags=excluded.tags,storage_path=excluded.storage_path,file_size_bytes=excluded.file_size_bytes,
   verified_at=now_ms,expires_at=expiry;
 UPDATE source_versions SET status='SUPERSEDED',superseded_at=now_ms,superseded_by_version=ver
   WHERE tenant_id=t AND source_id=sid AND version=ver-1 AND status='VERIFIED';
 INSERT INTO source_versions(source_id,tenant_id,version,sha256,storage_path,file_size_bytes,status,
                             created_by,created_at,verified_at,verified_by)
 VALUES (sid,t,ver,d,place,octet_length(txt),'VERIFIED',actor,now_ms,now_ms,actor);
 INSERT INTO hrb_search_text VALUES(t,sid,ver,d,txt,doc->>'revision',(doc->>'readAt')::bigint,doc->>'authority',doc->>'model');
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(doc->'chunks') el WHERE strpos(txt,el->>'text')=0)
 THEN RAISE EXCEPTION 'INVALID_EXCERPT'; END IF;
 INSERT INTO hrb_search_passage SELECT t,sid,ver,(chunk->>'ordinal')::int,chunk->>'text',(chunk->>'vector')::vector
 FROM jsonb_array_elements(doc->'chunks') chunk;
 FOREACH gate IN ARRAY ARRAY['G1_INGESTION','G2_FRESHNESS','G3_AUTHORITY','G4_CONSISTENCY','G5_PURPOSE_FIT'] LOOP
  INSERT INTO source_gate_results(source_id,version,tenant_id,gate_id,status,detail,evaluated_at,evaluated_by)
  VALUES(sid,ver,t,gate,'PASS','HRB_REPOSITORY_ONLY '||d,now_ms,actor::text);
 END LOOP;
 INSERT INTO source_audit_log(source_id,tenant_id,action,version,performed_by,detail,created_at)
 VALUES(sid,t,'VERIFIED',ver,actor,'Pinned local snapshot '||d,now_ms);
 RETURN jsonb_build_object('sourceId',sid,'verified',true,'externalVerified',false,'version',ver,'sha256',d,'replay',false);
END $$;

-- Scope before exact cosine ranking. Exact filtering prevents approximate global
-- neighbours from crowding a small tenant out of the result set.
CREATE OR REPLACE FUNCTION hrb_search_rank(t text, allowed_tags text[], q vector, tenant_only boolean)
RETURNS TABLE(source_id varchar,version int,sha256 text,body text,passage text,score double precision,
              read_at bigint,revision text,classification varchar)
LANGUAGE plpgsql AS $$
BEGIN
 IF t IS NULL OR t IN ('','1','default') OR q IS NULL OR cardinality(allowed_tags)=0 THEN RETURN; END IF;
 PERFORM set_config('hrb.search_tenant',t,true);
 RETURN QUERY WITH scoped AS MATERIALIZED (
   SELECT x.source_id,x.version,x.sha256,x.body,p.passage,p.embedding,x.read_at,x.revision,r.classification
   FROM hrb_search_passage p JOIN hrb_search_text x USING(tenant_id,source_id,version)
   JOIN source_versions v ON v.tenant_id=x.tenant_id AND v.source_id=x.source_id AND v.version=x.version AND v.sha256=x.sha256
   JOIN source_registry r ON r.source_id=x.source_id AND r.tenant_id=x.tenant_id AND r.current_version=x.version
   WHERE x.tenant_id=t AND v.status='VERIFIED' AND v.verified_by IS NOT NULL AND r.status='VERIFIED'
     AND x.model='hrb-concepts-ar-en-1' AND (r.expires_at IS NULL OR r.expires_at>extract(epoch FROM clock_timestamp())*1000)
     AND ((r.classification='TENANT_APPROVED_SOURCE' AND x.authority='TENANT_APPROVED_SOURCE')
       OR (NOT tenant_only AND r.classification='CANONICAL_REPOSITORY_SOURCE' AND x.authority='HRB_REPOSITORY_ONLY'))
     AND r.tags::jsonb ?| allowed_tags AND strpos(x.body,p.passage)>0
     AND (SELECT count(DISTINCT g.gate_id)=5 AND bool_and(g.status='PASS') FROM source_gate_results g
        WHERE g.tenant_id=x.tenant_id AND g.source_id=x.source_id AND g.version=x.version
        AND g.gate_id IN ('G1_INGESTION','G2_FRESHNESS','G3_AUTHORITY','G4_CONSISTENCY','G5_PURPOSE_FIT'))
 ) SELECT s.source_id,s.version,s.sha256,s.body,s.passage,1-(s.embedding <=> q),s.read_at,s.revision,s.classification
 FROM scoped s WHERE (s.embedding <=> q)<0.95 ORDER BY s.embedding <=> q,s.source_id,s.passage LIMIT 24;
END $$;

-- Bind exact original text to a pre-approved tenant version. No metadata-only
-- upgrade, cross-tenant read or implicit approval is possible through this path.
CREATE OR REPLACE FUNCTION hrb_search_attach(t text, actor int, sid text, ver int, txt text, d text, chunks jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
 now_ms bigint:=floor(extract(epoch FROM clock_timestamp())*1000);
BEGIN
 IF t IS NULL OR t IN ('','1','default') OR actor IS NULL OR actor<=0 OR txt IS NULL OR
    d IS DISTINCT FROM encode(sha256(convert_to(txt,'UTF8')),'hex') OR
    coalesce(jsonb_array_length(chunks),0)<1 OR length(txt)>64000
 THEN RAISE EXCEPTION 'INVALID_TENANT_CONTENT'; END IF;
 PERFORM set_config('hrb.search_tenant',t,true);
 PERFORM pg_advisory_xact_lock(hashtextextended('hrb-search:'||t,0));
 PERFORM 1 FROM source_registry r JOIN source_versions v USING(tenant_id,source_id)
 WHERE r.tenant_id=t AND r.source_id=sid AND r.current_version=ver AND v.version=ver AND v.sha256=d
   AND r.classification='TENANT_APPROVED_SOURCE' AND r.status='VERIFIED' AND v.status='VERIFIED'
   AND v.verified_by IS NOT NULL AND (r.expires_at IS NULL OR r.expires_at>now_ms)
   AND jsonb_array_length(r.tags::jsonb)>0 AND length(trim(r.purpose))>0
   AND (SELECT count(DISTINCT gate_id)=5 AND bool_and(status='PASS') FROM source_gate_results
        WHERE tenant_id=t AND source_id=sid AND version=ver
         AND gate_id IN ('G1_INGESTION','G2_FRESHNESS','G3_AUTHORITY','G4_CONSISTENCY','G5_PURPOSE_FIT'))
 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNAPPROVED_TEXT_OR_VERSION'; END IF;
 IF EXISTS(SELECT 1 FROM hrb_search_text x WHERE x.tenant_id=t AND x.source_id=sid AND x.version=ver AND x.sha256=d) THEN
   RETURN jsonb_build_object('verified',true,'version',ver,'replay',true,'sourceId',sid,'sha256',d);
 END IF;
 IF EXISTS(SELECT 1 FROM hrb_search_text x JOIN source_registry r USING(tenant_id,source_id)
   WHERE x.tenant_id=t AND x.source_id<>sid AND x.sha256=d AND x.version=r.current_version AND r.status='VERIFIED'
      AND (r.expires_at IS NULL OR r.expires_at>now_ms))
 THEN RAISE EXCEPTION 'DUPLICATE_SOURCE'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(chunks) el WHERE strpos(txt,el->>'text')=0)
 THEN RAISE EXCEPTION 'INVALID_EXCERPT'; END IF;
 INSERT INTO hrb_search_text VALUES(t,sid,ver,d,txt,ver::text,now_ms,'TENANT_APPROVED_SOURCE','hrb-concepts-ar-en-1');
 INSERT INTO hrb_search_passage SELECT t,sid,ver,(chunk->>'ordinal')::int,chunk->>'text',(chunk->>'vector')::vector
 FROM jsonb_array_elements(chunks) chunk;
 INSERT INTO source_audit_log(source_id,tenant_id,action,version,performed_by,detail,created_at)
 VALUES(sid,t,'INDEXED',ver,actor,'Matched tenant content '||d,now_ms);
 RETURN jsonb_build_object('sourceId',sid,'verified',true,'version',ver,'sha256',d,'replay',false);
END $$;
COMMIT;
