BEGIN;
CREATE TABLE IF NOT EXISTS site_live_links (
 id uuid PRIMARY KEY, tenant_id varchar(64) NOT NULL REFERENCES tenants(id),
 branch_id integer NOT NULL, name varchar(160) NOT NULL,
 source_kind varchar(32) NOT NULL CHECK(source_kind IN ('BROWSER_CAMERA','BROWSER_SCREEN')),
 created_by integer NOT NULL, publisher_user_id integer,
 invite_hash char(64) NOT NULL, publisher_hash char(64),
 status varchar(16) NOT NULL DEFAULT 'INVITED' CHECK(status IN ('INVITED','ACTIVE','REVOKED','ENDED')),
 allow_recording boolean NOT NULL DEFAULT false,
 invite_expires_at timestamptz NOT NULL, session_expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), claimed_at timestamptz,
 UNIQUE(tenant_id,id),
 FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id)
);
CREATE INDEX IF NOT EXISTS site_live_links_site_idx ON site_live_links(tenant_id,branch_id,created_at);
CREATE TABLE IF NOT EXISTS site_live_signals (
 id bigserial PRIMARY KEY, tenant_id varchar(64) NOT NULL, link_id uuid NOT NULL,
 sender varchar(12) NOT NULL CHECK(sender IN ('VIEWER','PUBLISHER')),
 kind varchar(12) NOT NULL CHECK(kind IN ('OFFER','ANSWER','ICE','READY','STOP')),
 payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 FOREIGN KEY(tenant_id,link_id) REFERENCES site_live_links(tenant_id,id),
 CHECK(octet_length(payload::text)<=70000)
);
CREATE INDEX IF NOT EXISTS site_live_signals_poll_idx ON site_live_signals(tenant_id,link_id,id);
COMMIT;
