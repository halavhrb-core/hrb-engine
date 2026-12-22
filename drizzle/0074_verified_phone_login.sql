-- Additive. Do not backfill from customer, contact or employee records.
-- Changing the lookup key requires a planned re-enrolment of verified users.
BEGIN;

CREATE TABLE IF NOT EXISTS verified_phone_logins (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  phone_hash char(64) NOT NULL UNIQUE CHECK (phone_hash ~ '^[a-f0-9]{64}$'),
  verified_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- No phone number, IP address, SMS content or verification code is stored here.
CREATE TABLE IF NOT EXISTS phone_login_challenges (
  request_id uuid PRIMARY KEY,
  purpose varchar(5) NOT NULL CHECK (purpose IN ('link', 'login')),
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  phone_hash char(64) NOT NULL CHECK (phone_hash ~ '^[a-f0-9]{64}$'),
  ip_hash char(64) NOT NULL CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  state varchar(8) NOT NULL DEFAULT 'sending'
    CHECK (state IN ('sending', 'sent', 'checking', 'spent'))
);

CREATE INDEX IF NOT EXISTS phone_login_recent_phone ON phone_login_challenges (phone_hash, created_at);
CREATE INDEX IF NOT EXISTS phone_login_recent_ip ON phone_login_challenges (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS phone_login_recent_user ON phone_login_challenges (user_id, created_at);
CREATE INDEX IF NOT EXISTS phone_login_cleanup ON phone_login_challenges (created_at);
CREATE UNIQUE INDEX IF NOT EXISTS phone_login_one_active_number ON phone_login_challenges (phone_hash) WHERE state <> 'spent';
CREATE UNIQUE INDEX IF NOT EXISTS phone_login_one_active_user ON phone_login_challenges (user_id) WHERE state <> 'spent';

COMMIT;
