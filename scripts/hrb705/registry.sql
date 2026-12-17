-- Executed by registry.py only. No application, credential, or n8n-owned tables are modified.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '20s';
DO $guard$
BEGIN
  IF current_database() <> 'hrb_n8n' OR session_user <> 'hrb_registry'
     OR inet_server_addr() IS NULL
     OR EXISTS (SELECT FROM pg_roles WHERE rolname = session_user AND
         (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
     OR pg_has_role('hrb_n8n', session_user, 'MEMBER')
     OR pg_has_role(session_user, 'hrb_n8n', 'MEMBER')
  THEN RAISE EXCEPTION 'incorrect local registry role'; END IF;
  PERFORM pg_advisory_xact_lock(705, 76);
END
$guard$;
CREATE SCHEMA IF NOT EXISTS hrb_release;
DO $owner$
BEGIN
  IF (SELECT nspowner FROM pg_namespace WHERE nspname = 'hrb_release') <> current_user::regrole
     OR has_schema_privilege('hrb_n8n','hrb_release','CREATE')
  THEN RAISE EXCEPTION 'unexpected registry ownership or privileges'; END IF;
END
$owner$;
REVOKE ALL ON SCHEMA hrb_release FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hrb_release.manifests (
  sha text PRIMARY KEY CHECK (sha ~ '^[a-f0-9]{40}$'),
  build text NOT NULL CHECK (build ~ '^[a-f0-9]{64}$'),
  signed_digest text NOT NULL UNIQUE CHECK (signed_digest ~ '^[a-f0-9]{64}$'),
  packet jsonb NOT NULL CHECK (encode(sha256(decode(packet->>'raw', 'hex')), 'hex') = signed_digest),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS hrb_release.entries (
  sha text NOT NULL REFERENCES hrb_release.manifests(sha),
  kind text NOT NULL CHECK (kind IN ('task', 'agent', 'capability')),
  id text NOT NULL,
  decision text NOT NULL CHECK (decision = CASE kind WHEN 'task' THEN 'closed' ELSE 'approved' END),
  proof text NOT NULL CHECK (proof ~ '^[a-f0-9]{64}$'),
  PRIMARY KEY (sha, kind, id),
  UNIQUE (sha, proof)
);
REVOKE ALL ON hrb_release.manifests, hrb_release.entries FROM PUBLIC, hrb_n8n;
CREATE OR REPLACE VIEW hrb_release.decisions AS
  SELECT m.sha, m.build, e.kind, e.id, e.decision, e.proof, m.signed_digest, m.recorded_at
  FROM hrb_release.entries e JOIN hrb_release.manifests m USING (sha);
REVOKE ALL ON hrb_release.decisions FROM PUBLIC, hrb_n8n;
GRANT USAGE ON SCHEMA hrb_release TO hrb_n8n;
GRANT SELECT ON hrb_release.decisions TO hrb_n8n;

-- Only hex, injected via stdin. No secrets or evidence are passed in command-line arguments.
CREATE TEMP TABLE request ON COMMIT DROP AS
  SELECT p, convert_from(decode(p->>'raw','hex'),'UTF8')::jsonb AS doc
  FROM (SELECT convert_from(decode('@PACKET_HEX@','hex'),'UTF8')::jsonb AS p) q;
CREATE TEMP TABLE desired ON COMMIT DROP AS
  SELECT doc->>'sha' AS sha, item->>'kind' AS kind, item->>'id' AS id,
         CASE item->>'kind' WHEN 'task' THEN 'closed' ELSE 'approved' END AS decision,
         item->'proofs'->>-1 AS proof
  FROM request, jsonb_array_elements(doc->'entries') item;
DO $register$
DECLARE
  r record;
  fresh boolean;
BEGIN
  SELECT * INTO STRICT r FROM request;
  IF NOT (to_timestamp((r.doc->>'expires_at')::bigint) > clock_timestamp()
          AND r.doc->>'sha' = r.p->>'sha' AND r.doc->>'build' = r.p->>'build')
     OR (SELECT count(*) FROM desired WHERE kind = 'task') <> 11
     OR (SELECT count(*) FROM desired WHERE kind = 'agent') <> 29
     OR (SELECT count(*) FROM desired WHERE kind = 'capability') <> 33
  THEN RAISE EXCEPTION 'release rejected'; END IF;
  INSERT INTO hrb_release.manifests(sha, build, signed_digest, packet)
    VALUES (r.p->>'sha', r.p->>'build', r.p->>'manifest', r.p)
    ON CONFLICT (sha) DO NOTHING;
  fresh := FOUND;
  IF fresh THEN
    INSERT INTO hrb_release.entries(sha, kind, id, decision, proof) SELECT * FROM desired;
  ELSIF NOT EXISTS (SELECT FROM hrb_release.manifests WHERE sha = r.p->>'sha' AND packet = r.p)
  THEN RAISE EXCEPTION 'conflicting evidence for commit'; END IF;
  IF EXISTS (SELECT * FROM desired EXCEPT SELECT * FROM hrb_release.entries)
     OR (SELECT count(*) FROM hrb_release.entries WHERE sha = r.p->>'sha') <> 73
  THEN RAISE EXCEPTION 'registry readback mismatch'; END IF;
  PERFORM set_config('hrb.inserted', CASE WHEN fresh THEN '73' ELSE '0' END, true);
END
$register$;
SELECT current_setting('hrb.inserted');
COMMIT;
