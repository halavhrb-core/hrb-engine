-- Standalone review DDL only. Never run at application startup.
-- No authorization data, messages, file contents or provider tokens.
CREATE TABLE madar_elias_plan_ledger (
    owner_id integer NOT NULL CHECK (owner_id > 0),
    scope text NOT NULL DEFAULT 'business' CHECK (scope = 'business'),
    source_revision text NOT NULL CHECK (source_revision ~ '^[0-9a-f]{40}$'),
    operation text NOT NULL CHECK (operation IN (
        'gmail.connection.read','drive.connection.read','build.verify','quality.review','automation.review'
    )),
    artifact_sha256 text NOT NULL CHECK (artifact_sha256 ~ '^[0-9a-f]{64}$'),
    request_id uuid PRIMARY KEY,
    lease_id uuid NOT NULL UNIQUE,
    lease_version bigint NOT NULL DEFAULT 1 CHECK (lease_version > 0),
    expires_at timestamptz NOT NULL,
    agent_id text,
    recorded_at timestamptz,
    UNIQUE (owner_id, source_revision, operation, artifact_sha256),
    CHECK ((agent_id IS NULL) = (recorded_at IS NULL)),
    CHECK (agent_id IS NULL OR agent_id = CASE operation
        WHEN 'gmail.connection.read' THEN 'integrations'
        WHEN 'drive.connection.read' THEN 'integrations'
        WHEN 'build.verify' THEN 'platform-maintenance'
        WHEN 'quality.review' THEN 'quality-review'
        WHEN 'automation.review' THEN 'ai-automation'
    END)
);
