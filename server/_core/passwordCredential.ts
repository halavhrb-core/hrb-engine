import { hash as argonHash, verify as argonVerify, Algorithm } from "@node-rs/argon2";
import { sql } from "drizzle-orm";
import * as db from "../db";

/**
 * First-party password credentials.
 *
 * Microsoft sign-in is the only route into the live platform, so a rejected
 * Entra secret locks the owner out of the very console needed to fix it. This
 * module gives the platform a credential it owns end to end, without weakening
 * the Microsoft path.
 *
 * Three properties are treated as non-negotiable:
 *
 *   1. Only a verifier is stored. Argon2id with its salt and parameters encoded
 *      in the string, so a database disclosure yields no usable password and
 *      the cost can be raised later without a schema change.
 *   2. Lockout state lives in PostgreSQL. An in-memory counter resets on every
 *      restart and is not shared between instances, which hands an attacker a
 *      fresh budget for free.
 *   3. A missing account and a wrong password are indistinguishable to the
 *      caller and cost roughly the same wall-clock time, so the endpoint cannot
 *      be used to enumerate who has an account.
 */

// Argon2id at the OWASP-recommended floor: 19 MiB, two passes, one lane.
// Raising these later is safe: the parameters travel inside each stored hash,
// so old hashes keep verifying and only new ones use the stronger cost.
const ARGON_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;
export const MIN_PASSWORD_LENGTH = 12;

export type LoginOutcome =
  | { status: "ok"; userId: number; openId: string; role: string; mustChangePassword: boolean }
  | { status: "invalid_credentials" }
  | { status: "locked"; lockedUntil: Date }
  | { status: "no_password_set" }
  | { status: "unavailable" };

export async function hashPassword(plaintext: string): Promise<string> {
  if (plaintext.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  return argonHash(plaintext, ARGON_OPTIONS);
}

/**
 * Verify a password against a stored hash.
 *
 * A malformed or foreign hash returns false rather than throwing. A thrown
 * error here would surface as a 500 and distinguish "this row is corrupt" from
 * "wrong password", which is a disclosure the login path must not make.
 */
export async function verifyPassword(storedHash: string, plaintext: string): Promise<boolean> {
  try {
    return await argonVerify(storedHash, plaintext);
  } catch {
    return false;
  }
}

/**
 * Spend one verification's worth of work on a throwaway value.
 *
 * Called when no account or no credential matches. Without it the endpoint
 * answers unknown addresses measurably faster than known ones, which turns a
 * login form into an account-enumeration oracle.
 */
async function absorbTimingForMissingAccount(): Promise<void> {
  await argonHash("timing-equalisation-only", ARGON_OPTIONS);
}

export async function attemptPasswordLogin(email: string, plaintext: string): Promise<LoginOutcome> {
  const database = await db.getDb();
  if (!database) return { status: "unavailable" };

  const normalisedEmail = email.trim().toLowerCase();
  if (!normalisedEmail || !plaintext) {
    await absorbTimingForMissingAccount();
    return { status: "invalid_credentials" };
  }

  const found = await database.execute(sql`
    SELECT
      u.id            AS user_id,
      u.openid        AS open_id,
      u.role          AS role,
      c.password_hash AS password_hash,
      c.failed_attempts,
      c.locked_until,
      c.must_change_password
    FROM users u
    LEFT JOIN user_password_credentials c ON c.user_id = u.id
    WHERE u.email IS NOT NULL
      AND lower(u.email) = ${normalisedEmail}
      AND u.status = 'active'
    LIMIT 1
  `);

  const row = found.rows[0] as
    | {
        user_id: number;
        open_id: string;
        role: string;
        password_hash: string | null;
        failed_attempts: number | null;
        locked_until: Date | string | null;
        must_change_password: boolean | null;
      }
    | undefined;

  if (!row) {
    await absorbTimingForMissingAccount();
    return { status: "invalid_credentials" };
  }
  if (!row.password_hash) {
    await absorbTimingForMissingAccount();
    return { status: "no_password_set" };
  }

  const lockedUntil = row.locked_until ? new Date(row.locked_until) : null;
  if (lockedUntil && lockedUntil.getTime() > Date.now()) {
    // Return before verifying. Checking the password during a lockout would let
    // an attacker keep testing candidates and read the answer from the timing.
    return { status: "locked", lockedUntil };
  }

  const matches = await verifyPassword(row.password_hash, plaintext);

  if (!matches) {
    // Increment from the database value rather than the earlier SELECT snapshot.
    // Concurrent failures must each consume budget, while a password rotation
    // makes this stale verification ineligible to mutate the new credential.
    await database.execute(sql`
      UPDATE user_password_credentials
      SET failed_attempts = COALESCE(failed_attempts, 0) + 1,
          last_failed_at  = now(),
          locked_until    = CASE
            WHEN COALESCE(failed_attempts, 0) + 1 >= ${MAX_FAILED_ATTEMPTS}
              THEN now() + ${LOCKOUT_MINUTES} * interval '1 minute'
            ELSE locked_until
          END,
          updated_at      = now()
      WHERE user_id = ${row.user_id}
        AND password_hash = ${row.password_hash}
    `);
    return { status: "invalid_credentials" };
  }

  // Compare-and-swap the exact hash that was verified. If a reset rotated the
  // password or a concurrent failure locked the row during Argon2 work, the old
  // verification cannot mint a new session.
  const cleared = await database.execute(sql`
    UPDATE user_password_credentials
    SET failed_attempts   = 0,
        locked_until      = NULL,
        last_succeeded_at = now(),
        updated_at        = now()
    WHERE user_id = ${row.user_id}
      AND password_hash = ${row.password_hash}
      AND (locked_until IS NULL OR locked_until <= now())
    RETURNING user_id
  `);

  if (cleared.rows.length !== 1) {
    return { status: "invalid_credentials" };
  }

  return {
    status: "ok",
    userId: row.user_id,
    openId: row.open_id,
    role: row.role,
    mustChangePassword: row.must_change_password === true,
  };
}

/** Set or rotate a password. Rotation clears lockout so the new secret works immediately. */
export async function setPassword(userId: number, plaintext: string): Promise<void> {
  const database = await db.getDb();
  if (!database) throw new Error("Database unavailable");
  const passwordHash = await hashPassword(plaintext);
  await database.execute(sql`
    INSERT INTO user_password_credentials (user_id, password_hash, password_changed_at, must_change_password)
    VALUES (${userId}, ${passwordHash}, now(), false)
    ON CONFLICT (user_id) DO UPDATE
      SET password_hash        = ${passwordHash},
          password_changed_at  = now(),
          must_change_password = false,
          failed_attempts      = 0,
          locked_until         = NULL,
          updated_at           = now()
  `);
}


/**
 * Canonical cookies are signed but otherwise stateless. For users with a
 * first-party password, reject any cookie issued before the latest password
 * rotation. Accounts without a password credential keep their OAuth behavior.
 */
export async function isCanonicalSessionCurrent(
  userId: number,
  issuedAtSeconds: number | undefined,
): Promise<boolean> {
  const database = await db.getDb();
  if (!database) return false;

  const result = await database.execute(sql`
    SELECT password_changed_at
    FROM user_password_credentials
    WHERE user_id = ${userId}
    LIMIT 1
  `);
  const row = result.rows[0] as
    | { password_changed_at: Date | string | null }
    | undefined;

  if (!row || !row.password_changed_at) return true;
  if (!Number.isSafeInteger(issuedAtSeconds) || (issuedAtSeconds ?? 0) <= 0) {
    return false;
  }

  const changedAt = new Date(row.password_changed_at).getTime();
  if (!Number.isFinite(changedAt)) return false;

  // JWT iat has one-second precision; compare in the same unit so a newly
  // minted cookie is not rejected when password_changed_at includes millis.
  return Math.floor(changedAt / 1000) <= issuedAtSeconds!;
}
