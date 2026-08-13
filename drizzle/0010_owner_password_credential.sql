-- 0010_owner_password_credential
--
-- Microsoft is currently the only way into the platform, and the live sign-in
-- screen offers a lone "retry" button. When the Entra client secret is rejected
-- the owner cannot reach the platform at all, which is exactly the state
-- observed in production. That makes an external, unowned dependency the single
-- point of failure for all access, including the access needed to fix it.
--
-- This migration adds a first-party credential so the owner always has a way in
-- that this repository fully controls. It does not weaken Microsoft sign-in; it
-- removes Microsoft as a hard dependency for reaching the platform.
--
-- Design constraints honoured here:
--   * Verifier only. No plaintext, no reversible encryption, no password column
--     on `users`. Argon2id parameters and salt live inside the encoded string.
--   * One row per user, deleted with the user, so revocation is a single delete.
--   * Failure counters and lockout live in the database, not in memory, so a
--     restart cannot reset an attacker's budget and multiple instances share it.
--   * Rotation is observable: `password_changed_at` and `must_change_password`
--     let the platform force a rotation without touching application code.

CREATE TABLE IF NOT EXISTS user_password_credentials (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  password_changed_at timestamp NOT NULL DEFAULT now(),
  must_change_password boolean NOT NULL DEFAULT false,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamp,
  last_succeeded_at timestamp,
  last_failed_at timestamp,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT user_password_credentials_hash_is_argon2id
    CHECK (password_hash LIKE '$argon2id$%'),
  CONSTRAINT user_password_credentials_attempts_non_negative
    CHECK (failed_attempts >= 0)
);

COMMENT ON TABLE user_password_credentials IS
  'First-party password verifiers. Exists so platform access never depends solely on an external identity provider.';
COMMENT ON COLUMN user_password_credentials.password_hash IS
  'Argon2id encoded hash. Parameters and salt are embedded; never a plaintext or reversible value.';
COMMENT ON COLUMN user_password_credentials.locked_until IS
  'Set by the login path after repeated failures. Stored in PostgreSQL so lockout survives restarts and is shared across instances.';

-- Lockout sweeps and the login path both filter on this.
CREATE INDEX IF NOT EXISTS user_password_credentials_locked_until_idx
  ON user_password_credentials (locked_until)
  WHERE locked_until IS NOT NULL;

-- Sign-in resolves an account by email, case-insensitively. Without this the
-- login path degrades to a sequential scan as the user table grows, and a slow
-- login path is an availability problem under credential-stuffing load.
CREATE INDEX IF NOT EXISTS users_lower_email_idx
  ON users (lower(email))
  WHERE email IS NOT NULL;
